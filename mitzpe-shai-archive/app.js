(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG || {};
  var DEMO = !(CFG.supabaseUrl && CFG.supabaseAnonKey);
  var STORE = window.ArchiveStore;
  var MAX_MB = CFG.maxFileMB || 50;
  var MONTHS = ["ינואר","פברואר","מרץ","אפריל","מאי","יוני","יולי","אוגוסט","ספטמבר","אוקטובר","נובמבר","דצמבר"];
  var THIS_YEAR = new Date().getFullYear();
  var MAX_ROWS = 4; // מעל זה: שאלת תאריך אחת לכולן, עם אפשרות לפצל

  var $ = function (id) { return document.getElementById(id); };
  var items = [];        // { file, url, isVideo, date, source, hint, tooBig, month, year, done }
  var shared = { month: "", year: "" };
  var split = false;
  var voice = null;      // Blob
  var consentAt = null;  // מתי אישרו שימוש. כל בחירה חדשה דורשת אישור מחדש
  var sendState = null;  // { folder, uploaded:Set }

  // ---------- התחלה ----------
  document.title = CFG.siteName || document.title;
  document.querySelectorAll("[data-site-name]").forEach(function (el) { el.textContent = CFG.siteName; });
  document.querySelectorAll("[data-hero]").forEach(function (el) { el.src = CFG.heroImage; el.alt = CFG.heroAlt || ""; });
  if (DEMO) {
    $("demo-banner").hidden = false;
    $("send").textContent = "שליחה (הדגמה, לא נשמר)";
  }
  try { $("who").value = localStorage.getItem("archive-name") || ""; } catch (e) {}
  var AUTH = window.ArchiveAuth;
  // השם מחשבון Google, אם עוד לא כתבו שם
  if (AUTH && AUTH.live) AUTH.ready.then(function () { if (!$("who").value) AUTH.name().then(function (n) { if (n && !$("who").value) $("who").value = n; }); });

  $("pick").onclick = function () { $("file-input").click(); };
  $("file-input").onchange = function (e) { addFiles(e.target.files); e.target.value = ""; };
  $("clear").onclick = function () { reset(false); $("pick").focus(); };
  $("dates-split").onclick = function () { split = true; renderDates(); };
  $("send").onclick = send;
  $("terms-btn").onclick = function () {
    $("terms").hidden = !$("terms").hidden;
    $("terms-btn").setAttribute("aria-expanded", String(!$("terms").hidden));
  };
  $("consent-btn").onclick = function () { setConsent(!consentAt); };
  $("retry").onclick = function () { $("send-fail").hidden = true; upload(); };
  $("more").onclick = function () { reset(true); show("screen-upload"); };
  $("who").oninput = function () { $("who-err").hidden = true; $("who").removeAttribute("aria-invalid"); };

  // ---------- בחירת קבצים וקריאת תאריך ----------
  function addFiles(list) {
    var files = Array.prototype.slice.call(list || []);
    if (!files.length) return;
    $("pick-err").hidden = true;
    // כמה גדול מותר תלוי במחסן שמחובר
    (DEMO ? Promise.resolve(MAX_MB) : STORE.maxFileMB()).then(function (mb) { MAX_MB = mb; return Promise.all(files.map(readItem)); }).then(function (newItems) {
      items = items.concat(newItems);
      setConsent(false);
      render();
    });
  }

  function readItem(file) {
    var isVideo = /^video\//.test(file.type) || /\.(mov|mp4|m4v|3gp)$/i.test(file.name);
    var isDoc = !isVideo && !/^image\//.test(file.type) && !/\.(jpe?g|png|heic|heif|webp|gif)$/i.test(file.name);
    var it = { file: file, url: URL.createObjectURL(file), isVideo: isVideo, isDoc: isDoc, date: null, source: "none",
               hint: null, tooBig: isDoc && file.size > MAX_MB * 1024 * 1024,
               big: isVideo && file.size > MAX_MB * 1024 * 1024, // יוקטן לפני השליחה
               month: "", year: "" };
    // קובץ קטן נקרא לזיכרון כבר עכשיו. באנדרואיד הטלפון עלול לסגור את הגישה אליו עד השליחה
    var kept = !isVideo && file.size <= MAX_IMAGE_BYTES ? keep(file).then(function (b) { it.mem = b; }, function () {}) : Promise.resolve();
    // במסמכים אין תאריך צילום. רק שם קובץ, ואחרת שואלים.
    return kept.then(function () { return isDoc ? nameDate(file.name) : findDate(it.mem || file, isVideo, file.name); }).then(function (d) {
      if (d && d.date) { it.date = d.date; it.source = d.source; }
      else if (d && d.hint) { it.hint = d.hint; it.month = String(d.hint.m); it.year = String(d.hint.y); }
      return it;
    }).catch(function () { return it; });
  }

  function keep(file) { return slice(file, 0, file.size).then(function (b) { return blob(b, file.type); }); }
  function blob(bytes, type) { var b = new Blob([bytes], { type: type }); b.rawBytes = bytes; return b; } // store.js שולח את הבייטים עצמם
  function slice(file, start, end) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(new Uint8Array(r.result)); };
      r.onerror = rej;
      r.readAsArrayBuffer(file.slice(start, end));
    });
  }

  function findDate(file, isVideo, name) {
    var head = 1024 * 1024;
    return slice(file, 0, head).then(function (buf) {
      var d = isVideo ? null : exifDate(buf);
      if (d) return { date: d, source: "exif" };
      if (isVideo) {
        d = mvhdDate(buf);
        if (d) return { date: d, source: "video" };
        if (file.size > head) {
          return slice(file, Math.max(head, file.size - 2 * head), file.size).then(function (tail) {
            var t = mvhdDate(tail);
            return t ? { date: t, source: "video" } : nameDate(name);
          });
        }
      }
      return nameDate(name);
    });
  }

  // תאריך צילום מתוך EXIF (JPEG, HEIC ועוד): מחפשים "Exif\0\0" ומשם קוראים
  function exifDate(b) {
    for (var i = 0; i < b.length - 14; i++) {
      if (b[i] === 0x45 && b[i+1] === 0x78 && b[i+2] === 0x69 && b[i+3] === 0x66 && b[i+4] === 0 && b[i+5] === 0) {
        var d = parseTiff(b, i + 6);
        if (d) return d;
      }
    }
    return null;
  }
  function parseTiff(b, t) {
    var le = b[t] === 0x49 && b[t+1] === 0x49;
    if (!le && !(b[t] === 0x4D && b[t+1] === 0x4D)) return null;
    var u16 = function (o) { o += t; return le ? b[o] | b[o+1] << 8 : b[o] << 8 | b[o+1]; };
    var u32 = function (o) { o += t; return le ? (b[o] | b[o+1] << 8 | b[o+2] << 16 | b[o+3] << 24) >>> 0 : (b[o] << 24 | b[o+1] << 16 | b[o+2] << 8 | b[o+3]) >>> 0; };
    if (u16(2) !== 42) return null;
    var found = {};
    function ifd(off, depth) {
      if (!off || t + off + 2 > b.length || depth > 2) return;
      var n = u16(off);
      for (var k = 0; k < n; k++) {
        var e = off + 2 + k * 12;
        if (t + e + 12 > b.length) return;
        var tag = u16(e), val = u32(e + 8);
        if (tag === 0x8769) ifd(val, depth + 1);
        else if (tag === 0x9003 || tag === 0x9004 || tag === 0x0132) {
          var s = "";
          for (var c = 0; c < 19 && t + val + c < b.length; c++) s += String.fromCharCode(b[t + val + c]);
          var m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(s);
          if (m && +m[1] > 1990) found[tag] = m[1] + "-" + m[2] + "-" + m[3] + "T" + m[4] + ":" + m[5] + ":" + m[6];
        }
      }
    }
    ifd(u32(4), 0);
    return found[0x9003] || found[0x9004] || found[0x0132] || null;
  }

  // תאריך יצירה של סרטון (MP4/MOV): תיבת mvhd, שניות מ-1904
  function mvhdDate(b) {
    for (var i = 0; i < b.length - 20; i++) {
      if (b[i] === 0x6D && b[i+1] === 0x76 && b[i+2] === 0x68 && b[i+3] === 0x64) {
        var v = b[i+4], o = i + 8, secs;
        if (v === 1) secs = (b[o] * 2 ** 56) + (b[o+1] * 2 ** 48) + (b[o+2] * 2 ** 40) + (b[o+3] * 2 ** 32) + ((b[o+4] << 24 | b[o+5] << 16 | b[o+6] << 8 | b[o+7]) >>> 0);
        else secs = (b[o] << 24 | b[o+1] << 16 | b[o+2] << 8 | b[o+3]) >>> 0;
        var ms = (secs - 2082844800) * 1000, d = new Date(ms);
        if (secs && d.getFullYear() >= 2005 && d.getFullYear() <= THIS_YEAR + 1) return localIso(d);
      }
    }
    return null;
  }
  function localIso(d) {
    var p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
  }

  // שם קובץ כמו IMG_20230514_123456.jpg. בוואטסאפ (IMG-20230514-WA0003) זה תאריך הקבלה, אז רק רמז
  function nameDate(name) {
    var m = /(?:^|\D)(20[0-3]\d)[-_]?(0[1-9]|1[0-2])[-_]?(0[1-9]|[12]\d|3[01])(?:\D|$)/.exec(name);
    if (!m || +m[1] > THIS_YEAR) return null;
    if (/-WA\d+|whatsapp/i.test(name)) return { hint: { y: +m[1], m: +m[2] } };
    return { date: m[1] + "-" + m[2] + "-" + m[3], source: "filename" };
  }

  // ---------- תצוגה ----------
  function thumbEl(it, small) {
    var d = document.createElement("div");
    d.className = "thumb" + (!it.date && !small ? " nodate" : "");
    var media;
    if (it.isDoc) {
      media = Object.assign(document.createElement("div"), { className: "ph doc", textContent: "📄 " + it.file.name });
    } else if (it.isVideo) {
      media = document.createElement("video");
      media.src = it.url + "#t=0.1"; media.muted = true; media.playsInline = true; media.preload = "metadata";
    } else {
      media = document.createElement("img");
      media.src = it.url; media.alt = "";
      media.onerror = function () { media.replaceWith(Object.assign(document.createElement("div"), { className: "ph", textContent: "תמונה" })); };
    }
    d.appendChild(media);
    if (!it.date && !small) d.appendChild(Object.assign(document.createElement("div"), { className: "q", textContent: "?" }));
    if (it.isVideo) d.appendChild(Object.assign(document.createElement("div"), { className: "vid", textContent: "▶" }));
    return d;
  }

  function setConsent(on) {
    consentAt = on ? new Date().toISOString() : null;
    $("consent-btn").setAttribute("aria-pressed", String(on));
    $("consent-err").hidden = true;
  }

  function render() {
    var has = items.length > 0;
    $("consent").hidden = !has;
    document.body.classList.toggle("has-files", has);
    $("intro").hidden = has; $("small-title").hidden = !has;
    $("pick").hidden = has; $("chosen").hidden = !has; $("chat-open").hidden = has;

    var box = $("thumbs"); box.innerHTML = "";
    var shown = items.length > 8 ? 7 : items.length;
    for (var i = 0; i < shown; i++) box.appendChild(thumbEl(items[i]));
    if (items.length > 8) box.appendChild(Object.assign(document.createElement("div"), { className: "thumb more", textContent: "+" + (items.length - 7) }));

    $("count").textContent = "נבחרו " + countText(items);

    var big = items.filter(function (x) { return x.tooBig; });
    $("too-big").hidden = !big.length;
    if (big.length) $("too-big").textContent = (big.length === 1 ? "קובץ אחד גדול מדי" : big.length + " קבצים גדולים מדי") +
      " (עד " + MAX_MB + "MB לקובץ). " + (big.length === 1 ? "הוא לא יישלח בינתיים, אל תמחקו אותו מהטלפון." : "הם לא יישלחו בינתיים, אל תמחקו אותם מהטלפון.");
    var lost = items.filter(function (x) { return x.unreadable; }).length;
    $("unreadable").hidden = !lost;
    $("unreadable").textContent = (lost === 1 ? "קובץ אחד לא נשלח, כי הטלפון לא נתן לנו לקרוא אותו." : lost + " קבצים לא נשלחו, כי הטלפון לא נתן לנו לקרוא אותם.") + " לחצו על \"בחירה מחדש\" ובחרו שוב. אם זה חוזר, פתחו קודם את התמונה בגלריה כדי שתרד לטלפון.";
    var vids = items.filter(function (x) { return x.big && !x.tooBig; }).length;
    $("will-shrink").hidden = !vids;
    $("will-shrink").textContent = (vids === 1 ? "סרטון אחד גדול מ-" : vids + " סרטונים גדולים מ-") + MAX_MB + "MB. נוריד קצת מהאיכות בטלפון לפני השליחה. זה יכול לקחת כמה דקות.";
    renderDates();
  }

  function countText(list) {
    var vids = list.filter(function (x) { return x.isVideo; }).length, docs = list.filter(function (x) { return x.isDoc; }).length;
    var pics = list.length - vids - docs;
    var parts = [];
    if (pics) parts.push(pics === 1 ? "תמונה אחת" : pics + " תמונות");
    if (vids) parts.push(vids === 1 ? "סרטון אחד" : vids + " סרטונים");
    if (docs) parts.push(docs === 1 ? "מסמך אחד" : docs + " מסמכים");
    return parts.join(" ו");
  }

  function selects(cur, onChange) {
    var m = document.createElement("select"), y = document.createElement("select");
    m.setAttribute("aria-label", "חודש"); y.setAttribute("aria-label", "שנה");
    m.add(new Option("לא זוכר חודש", ""));
    MONTHS.forEach(function (n, i) { m.add(new Option(n, String(i + 1))); });
    y.add(new Option("שנה", ""));
    y.add(new Option("לא בטוח בשנה", "unsure"));
    for (var yr = THIS_YEAR; yr >= 2015; yr--) y.add(new Option(String(yr), String(yr)));
    y.add(new Option("לפני 2015", "before2015"));
    m.value = cur.month; y.value = cur.year;
    m.onchange = function () { onChange("month", m.value); };
    y.onchange = function () { onChange("year", y.value); };
    return [m, y];
  }

  function renderDates() {
    var nodate = items.filter(function (x) { return !x.date; });
    $("dates").hidden = !nodate.length;
    if (!nodate.length) return;
    var many = nodate.length > MAX_ROWS && !split;
    var n = nodate.length;
    $("dates-q").textContent = (n === 1 ? "לקובץ אחד אין תאריך" : "ל-" + n + " קבצים אין תאריך") + ". מתי זה היה בערך?";

    var sh = $("dates-shared"); sh.innerHTML = "";
    var each = $("dates-each"); each.innerHTML = "";
    $("dates-split").hidden = !many;
    if (many) {
      selects(shared, function (k, v) { shared[k] = v; nodate.forEach(function (x) { x[k] = v; }); })
        .forEach(function (s) { sh.appendChild(s); });
      return;
    }
    nodate.forEach(function (it, i) {
      var row = document.createElement("div"); row.className = "date-item";
      row.appendChild(thumbEl(it, true));
      selects(it, function (k, v) { it[k] = v; }).forEach(function (s) { if (n > 1) s.setAttribute("aria-label", s.getAttribute("aria-label") + ", קובץ " + (i + 1)); row.appendChild(s); });
      if (it.hint) row.appendChild(Object.assign(document.createElement("div"), { className: "date-hint", textContent: "הגיעה בוואטסאפ, אז אולי קצת לפני" }));
      each.appendChild(row);
    });
  }

  function reset(keepName) {
    items.forEach(function (x) { URL.revokeObjectURL(x.url); });
    items = []; shared = { month: "", year: "" }; split = false; sendState = null;
    setConsent(false);
    if (keepName) { voice = null; $("note").value = ""; setVoice("idle"); }
    render();
  }

  function show(id) {
    ["screen-upload", "screen-sending", "screen-done"].forEach(function (s) { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
    focusTitle($(id));
  }
  // נגישות: כשהמסך מתחלף עוברים לכותרת שלו, כדי שקורא מסך יקריא אותה
  function focusTitle(el) {
    var h = Array.prototype.filter.call(el.querySelectorAll("h1"), function (x) { return x.offsetParent; })[0];
    if (h) h.focus({ preventScroll: true });
  }
  function bar(pct) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    $("bar-fill").style.width = pct + "%"; $("bar").setAttribute("aria-valuenow", pct);
  }
  // הקראה של ההתקדמות, לכל היותר פעם בעשר שניות
  var saidAt = 0;
  function say(t) {
    if (Date.now() - saidAt < 10000 || $("say").textContent === t) return;
    saidAt = Date.now(); $("say").textContent = t;
  }

  // ---------- הקלטה ----------
  var rec = null, chunks = [], timer = null;
  if (!(navigator.mediaDevices && window.MediaRecorder)) $("rec").hidden = true;
  function setVoice(s) {
    $("voice-idle").hidden = s !== "idle"; $("voice-rec").hidden = s !== "rec"; $("voice-done").hidden = s !== "done";
    if (s === "rec") $("voice-rec").focus(); else if (s === "done") $("again").focus();
  }
  function startRec() {
    $("voice-err").hidden = true;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      chunks = []; rec = new MediaRecorder(stream);
      rec.ondataavailable = function (e) { if (e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        voice = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setVoice("done");
      };
      rec.start();
      var t0 = Date.now();
      $("rec-time").textContent = "0:00";
      timer = setInterval(function () {
        var s = Math.floor((Date.now() - t0) / 1000);
        $("rec-time").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      }, 500);
      setVoice("rec");
    }).catch(function () { $("voice-err").hidden = false; setVoice("idle"); });
  }
  $("rec").onclick = startRec;
  $("again").onclick = startRec;
  $("voice-rec").onclick = function () { clearInterval(timer); if (rec && rec.state !== "inactive") rec.stop(); };

  // ---------- שליחה ----------
  function send() {
    if (!items.length) { $("pick-err").hidden = false; return; }
    var name = $("who").value.trim();
    if (!name) { $("who-err").hidden = false; $("who").setAttribute("aria-invalid", "true"); $("who").focus(); return; }
    if (!consentAt) { $("consent-err").hidden = false; $("consent-btn").focus(); return; }
    try { localStorage.setItem("archive-name", name); } catch (e) {}
    if (rec && rec.state === "recording") { $("voice-rec").click(); setTimeout(send, 300); return; }
    var stamp = localIso(new Date()).replace(/[:T]/g, "-");
    sendState = { folder: "inbox/" + (CFG.site ? CFG.site + "__" : "") + stamp + "_" + Math.random().toString(36).slice(2, 8), uploaded: {} };
    items.forEach(function (x) { x.unreadable = false; }); // כל שליחה היא ניסיון חדש
    show("screen-sending");
    upload();
  }

  function sendable() { return items.filter(function (x) { return !x.tooBig && !x.unreadable; }); }

  function fileKey(it, i) {
    var ext = it.upload && it.upload !== it.file && it.upload !== it.mem ? (it.isVideo ? "mp4" : "jpg") : (/\.([a-z0-9]{1,5})$/i.exec(it.file.name) || [, it.isVideo ? "mp4" : it.isDoc ? "bin" : "jpg"])[1].toLowerCase();
    return sendState.folder + "/" + String(i + 1).padStart(3, "0") + "." + ext;
  }

  function info(list) {
    return {
      site: CFG.siteName, status: "approved", submitted_at: new Date().toISOString(), consent_at: consentAt, consent_text: $("consent-text").textContent.trim(),
      name: $("who").value.trim(), note: $("note").value.trim(), voice: voice ? sendState.folder + "/voice" + voiceExt() : null,
      user_agent: navigator.userAgent,
      files: list.map(function (it, i) {
        var precise = !!it.date;
        return {
          stored_as: fileKey(it, i), original_name: it.file.name, original_size: it.file.size, type: it.file.type,
          size: (it.upload || it.file).size, shrunk: !!(it.upload && it.upload !== it.file && it.upload !== it.mem),
          date: it.date, date_source: it.source,
          date_exact: precise,
          approx_month: precise ? null : (it.month ? +it.month : null),
          approx_year: precise ? null : (it.year || null),
          whatsapp_hint: it.hint ? it.hint.y + "-" + String(it.hint.m).padStart(2, "0") : null
        };
      }),
      skipped_too_big: items.filter(function (x) { return x.tooBig; }).map(function (x) { return x.file.name; })
    };
  }
  function voiceExt() { return /mp4|aac/.test(voice.type) ? ".m4a" : /ogg/.test(voice.type) ? ".ogg" : ".webm"; }

  function upload() {
    window.onbeforeunload = function () { return "השליחה עוד לא הסתיימה"; };
    $("sending-text").textContent = "מכינים את התמונות…";
    var list = sendable();
    // מקטינים כל תמונה לעד 1.5MB לפני השליחה. התאריך כבר נקרא מהמקור ונשמר בנפרד.
    list.reduce(function (p, it) { return p.then(function () { return prepare(it); }); }, Promise.resolve())
      .then(function () {
        list = sendable(); // סרטון שלא הצלחנו להקטין יורד מהרשימה
        if (list.length) return uploadPrepared(list);
        window.onbeforeunload = null;
        render(); show("screen-upload");
      });
  }

  var MAX_IMAGE_BYTES = (CFG.maxImageMB || 1.5) * 1024 * 1024;
  function prepare(it) {
    if (it.upload || it.unreadable) return Promise.resolve();
    // בודקים שהטלפון עדיין נותן לקרוא את הקובץ, לפני שמתחילים לשלוח
    var small = !it.isVideo && it.file.size <= MAX_IMAGE_BYTES;
    return (it.mem ? Promise.resolve() : small ? keep(it.file).then(function (b) { it.mem = b; }) : slice(it.file, Math.max(0, it.file.size - 1), it.file.size)).then(function () { return shrink(it); }, function (e) { console.warn("read", e); it.unreadable = true; });
  }
  function shrink(it) {
    if (it.big && !DEMO) return shrinkBig(it);
    if (it.isVideo || it.isDoc || it.file.size <= MAX_IMAGE_BYTES || !window.createImageBitmap) { it.upload = it.mem || it.file; return Promise.resolve(); }
    return smaller(it.file, MAX_IMAGE_BYTES, [2560, 2048, 1600, 1280]).then(function (b) { it.upload = b || it.file; }).catch(function () { it.upload = it.file; });
  }
  // תמונה קטנה יותר, הראשונה שנכנסת במשקל המבוקש
  function smaller(file, max, sides) {
    return createImageBitmap(file, { imageOrientation: "from-image" }).then(function (bmp) {
      var qs = [0.85, 0.75, 0.65], tries = [];
      sides.forEach(function (side) { qs.forEach(function (q) { tries.push([side, q]); }); });
      function attempt(k) {
        var side = tries[k][0], q = tries[k][1];
        var scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
        var c = document.createElement("canvas");
        c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        return new Promise(function (res) { c.toBlob(res, "image/jpeg", q); }).then(function (b) {
          return b && b.size <= max || k + 1 >= tries.length ? b : attempt(k + 1);
        });
      }
      return attempt(0).then(function (b) { if (bmp.close) bmp.close(); return b; });
    });
  }
  // השליחה נחתכה: מקטינים את התמונה עוד קצת ומנסים שוב. בטלפון של איתן (31.12.2026) 1.25MB נחתכו ו-0.6MB עברו.
  // התאריך כבר נקרא מהמקור ונשמר בנפרד
  var LIGHT = 700 * 1024;
  function lighten(j) {
    var it = j.it;
    if (DEMO || !it || it.isVideo || it.isDoc || it.light || j.body.size <= LIGHT || !window.createImageBitmap || !navigator.onLine) return Promise.resolve();
    it.light = true;
    var make = function (src) { return smaller(src, LIGHT, [2048, 1600, 1280]); };
    return make(it.file).catch(function () { return make(it.upload); }).then(function (b) {
      if (!b || b.size >= j.body.size) return;
      it.upload = b;
      j.body = b; j.type = "image/jpeg"; j.key = fileKey(it, j.i);
    }).catch(function (e) { console.warn("lighten", e); });
  }

  function shrinkBig(it) {
    var lock = null, say = function (p) { $("sending-text").textContent = "מקטינים את הסרטון… " + Math.round(p * 100) + "%"; say($("sending-text").textContent); bar(p * 100); };
    say(0);
    // שהמסך לא ייכבה באמצע, כי אז הטלפון עוצר את ההקטנה
    var awake = navigator.wakeLock ? navigator.wakeLock.request("screen").then(function (l) { lock = l; }).catch(function () {}) : Promise.resolve();
    return awake.then(function () { return window.shrinkVideo(it.file, MAX_MB * 1024 * 1024, say); })
      .then(function (blob) { it.upload = blob; }, function (e) { console.warn("shrink", e); it.tooBig = true; })
      .then(function () { if (lock) lock.release(); bar(0); });
  }

  function uploadPrepared(list) {
    var jobs = list.map(function (it, i) {
      var shrunk = it.upload !== it.file && it.upload !== it.mem;
      return { it: it, i: i, key: fileKey(it, i), body: it.upload, type: shrunk ? it.upload.type || "image/jpeg" : (it.file.type || "application/octet-stream") };
    });
    if (voice) jobs.push({ key: sendState.folder + "/voice" + voiceExt(), body: voice, type: voice.type });
    var infoJob = { key: sendState.folder + "/info.json", type: "application/json" };
    var writeInfo = function () { infoJob.body = blob(new TextEncoder().encode(JSON.stringify(info(list), null, 2)), "application/json"); };
    writeInfo(); jobs.push(infoJob);

    var total = jobs.reduce(function (s, j) { return s + j.body.size; }, 0) || 1;
    var doneBytes = jobs.reduce(function (s, j) { return s + (sendState.uploaded[j.key] ? j.body.size : 0); }, 0);
    var idx = 0;
    function progress(extra) {
      bar((doneBytes + extra) / total * 100);
      var left = jobs.filter(function (j) { return !sendState.uploaded[j.key]; }).length;
      $("sending-text").textContent = left ? "נשארו עוד " + left + " קבצים" : "כמעט סיימנו";
      say($("sending-text").textContent);
    }
    function next() {
      while (idx < jobs.length && sendState.uploaded[jobs[idx].key]) idx++;
      if (idx >= jobs.length) {
        if (DEMO || sendState.registered) return finished(list.length);
        // רושמים כל קובץ ברשימת הארכיון, וכך הוא מופיע מיד בדף הצפייה
        return registerWithRetry(list, 3).then(function () { sendState.registered = true; finished(list.length); })
          .catch(function (e) { stuck("רישום ברשימה", e); });
      }
      var j = jobs[idx];
      if (j === infoJob) writeInfo(); // אולי תמונה הוקטנה בדרך
      put(j, progress).catch(function () { return lighten(j).then(function () { return putWithRetry(j, 3, progress); }); }).then(function () {
        sendState.uploaded[j.key] = true; doneBytes += j.body.size; progress(0); next();
      }).catch(function (e) { stuck("שליחת קובץ " + (idx + 1) + " מתוך " + jobs.length, e, j); });
    }
    progress(0);
    next();
  }

  // ---------- דיווח תקלה ----------
  // כשההעלאה נתקעת: מה נתקע ואיפה, בלי שמות קבצים ובלי פרטים אישיים. נשמר לבדיקה, ואפשר גם להעתיק או לשלוח לאיתן.
  var VERSION = "31.12-c";
  function stuck(step, err, job) {
    window.onbeforeunload = null;
    var code = Math.random().toString(36).slice(2, 7).toUpperCase(), net = navigator.connection || {}, ask = navigator.storage && navigator.storage.estimate;
    $("report").hidden = true; $("report-saved").hidden = true; $("report-copy").textContent = "להעתיק את פרטי התקלה";
    $("send-fail").hidden = false; $("retry").focus();
    var room = ask ? Promise.race([navigator.storage.estimate(), new Promise(function (r) { setTimeout(r, 1500); })]).catch(function () {}) : Promise.resolve();
    return room.then(function (s) {
      var text = [
        "תקלה בהעלאה: " + CFG.siteName, "קוד: " + code, "זמן: " + new Date().toLocaleString("he-IL"), "שלב: " + step,
        "שגיאה: " + (err && (err.message || err.name) || err) + (err && err.status ? " (" + err.status + ")" : "")
      ].concat(job ? ["קובץ: " + job.type + ", " + job.body.size + " bytes"] : [], (STORE.log || []).map(function (l) {
        return "- " + l.to + ": " + l.got + ", " + l.sent + "/" + l.size + ", " + l.ms + "ms";
      }), [
        "רשת: " + (navigator.onLine ? "מחובר" : "מנותק") + " " + [net.type, net.effectiveType, net.saveData ? "save-data" : ""].filter(Boolean).join(" "),
        "מקום לדפדפן: " + (s && s.quota ? Math.round((s.quota - s.usage) / 1048576) + "MB" : "לא ידוע"),
        "דפדפן: " + navigator.userAgent, "גרסה: " + VERSION
      ]).join("\n");
      $("report-text").textContent = text;
      $("report-wa").href = "https://wa.me/" + (CFG.helpPhone || "") + "?text=" + encodeURIComponent(text);
      $("report-copy").onclick = function () {
        var b = this;
        navigator.clipboard.writeText(text).then(function () { b.textContent = "הועתק"; }, function () {
          $("report-more").open = true; getSelection().selectAllChildren($("report-text")); b.textContent = "סימנו את הטקסט, אפשר להעתיק";
        });
      };
      $("report").hidden = false;
      return AUTH.headers({ "Content-Type": "application/json", "Prefer": "return=minimal" }).then(function (h) {
        return fetch(CFG.supabaseUrl.replace(/\/$/, "") + "/rest/v1/problem_reports", { method: "POST", headers: h, body: JSON.stringify({ code: code, site: CFG.site || CFG.heroSite, report: text.slice(0, 4000) }) });
      }).then(function (r) { $("report-saved").hidden = !r.ok; });
    }).catch(function (e) { console.warn("report", e); });
  }

  function registerWithRetry(list, tries) {
    return register(list).catch(function (err) {
      if (tries <= 1) throw err;
      return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return registerWithRetry(list, tries - 1); });
    });
  }

  function register(list) {
    var name = $("who").value.trim(), note = $("note").value.trim();
    var rows = list.map(function (it, i) {
      var precise = !!it.date, y = parseInt(it.year, 10), m = parseInt(it.month, 10);
      return {
        path: fileKey(it, i), folder: sendState.folder, type: it.isVideo ? "video" : it.isDoc ? "document" : "image",
        title: it.isDoc ? it.file.name.replace(/\.[^.]{1,5}$/, "").slice(0, 300) : null,
        date: precise ? String(it.date).slice(0, 10) : null, date_exact: precise,
        year: precise || isNaN(y) ? null : y, month: precise || isNaN(m) ? null : m,
        name: name || null, note: note || null, voice: voice ? sendState.folder + "/voice" + voiceExt() : null
      };
    });
    if (!rows.length) return Promise.resolve();
    return AUTH.headers({ "Content-Type": "application/json", "Prefer": "return=minimal,resolution=ignore-duplicates" }).then(function (headers) {
      return fetch(CFG.supabaseUrl.replace(/\/$/, "") + "/rest/v1/" + (CFG.itemsTable || "archive_items") + "?on_conflict=path", {
        method: "POST", headers: headers, body: JSON.stringify(rows)
      });
    }).then(function (r) { if (!r.ok) throw new Error(r.status); });
  }

  function putWithRetry(job, tries, onProgress) {
    return put(job, onProgress).catch(function (err) {
      if (tries <= 1) throw err;
      return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return putWithRetry(job, tries - 1, onProgress); });
    });
  }

  function put(job, onProgress) {
    if (DEMO) {
      // הדגמה: מדמים שליחה, שום דבר לא יוצא מהטלפון
      return new Promise(function (res) {
        var p = 0, step = Math.max(job.body.size / 6, 1);
        var t = setInterval(function () { p += step; onProgress(Math.min(p, job.body.size)); if (p >= job.body.size) { clearInterval(t); res(); } }, 60);
      });
    }
    // כל קובץ נשלח עם הכניסה של מי ששולח (רק מי שברשימה יכול להעלות)
    return STORE.put(job.key, job.body, job.type, onProgress);
  }

  function leftOut() {
    var big = items.filter(function (x) { return x.tooBig; });
    var lost = items.filter(function (x) { return x.unreadable; }).length;
    var more = lost ? " " + (lost === 1 ? "קובץ אחד לא נשלח, כי הטלפון לא נתן לנו לקרוא אותו. נסו לבחור אותו שוב." : lost + " קבצים לא נשלחו, כי הטלפון לא נתן לנו לקרוא אותם. נסו לבחור אותם שוב.") : "";
    if (!big.length) return more;
    return more + " " + (big.length === 1 ? "קובץ אחד היה גדול מדי ולא נשלח" : big.length + " קבצים היו גדולים מדי ולא נשלחו") + ". " + (big.length === 1 ? "אל תמחקו אותו מהטלפון." : "אל תמחקו אותם מהטלפון.");
  }

  function finished(n) {
    window.onbeforeunload = null;
    if (DEMO) {
      $("done-title").textContent = "זו רק הדגמה";
      $("done-text").textContent = "התמונות לא נשלחו ולא נשמרו בארכיון. הן נשארו רק בטלפון שלך, אל תמחקו אותן.";
    } else {
      $("done-title").textContent = "הגיע, תודה!";
      $("done-text").textContent = "קיבלנו " + countText(sendable()) + "." + leftOut();
    }
    show("screen-done");
  }

  render();
})();
