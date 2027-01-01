(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG || {};
  var AUTH = window.ArchiveAuth;
  var MONTHS = ["ינואר","פברואר","מרץ","אפריל","מאי","יוני","יולי","אוגוסט","ספטמבר","אוקטובר","נובמבר","דצמבר"];
  var $ = function (id) { return document.getElementById(id); };
  var all = [], list = [], cur = 0;

  document.title = CFG.siteName || document.title;
  document.querySelectorAll("[data-site-name]").forEach(function (el) { el.textContent = CFG.siteName; });
  document.querySelectorAll("[data-hero]").forEach(function (el) { el.src = "../" + CFG.heroImage; el.alt = CFG.heroAlt || ""; });

  // מחובר: רק מי שברשימה, עם קישורים זמניים לקבצים. בלי מחסן: קובץ ההדגמה.
  var LIVE = !!(AUTH && AUTH.live);
  var base = (CFG.supabaseUrl || "").replace(/\/$/, "");
  if (!LIVE) $("demo-banner").hidden = false;

  (LIVE ? AUTH.ready.then(loadLive) : fetch("demo.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) { return d.items || []; }))
    .then(function (items) {
      all = items.slice().sort(function (a, b) { var x = key(a), y = key(b); return x === y ? 0 : x > y ? -1 : 1; });
      list = all;
      render();
    }).catch(function () {
      $("timeline").innerHTML = '<div class="empty">לא הצלחנו לטעון את הארכיון. נסו שוב עוד מעט.</div>';
    });

  function loadLive() {
    return AUTH.headers().then(function (headers) {
      return fetch(base + "/rest/v1/" + (CFG.itemsTable || "archive_items") + "?select=path,type,date,date_exact,year,month,name,note,voice,title&status=eq.approved&order=date.desc.nullslast,created_at.desc,path.asc", { headers: headers, cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (rows) {
          var paths = [];
          rows.forEach(function (it) { paths.push(it.path); if (it.voice) paths.push(it.voice); });
          if (!paths.length) return [];
          return fetch(base + "/storage/v1/object/sign/" + CFG.bucket, {
            method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers),
            body: JSON.stringify({ expiresIn: 60 * 60 * 6, paths: paths })
          }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (signed) {
            var url = {};
            signed.forEach(function (s) { if (s.signedURL) url[s.path] = base + "/storage/v1" + s.signedURL; });
            return rows.filter(function (it) { return url[it.path]; }).map(function (it) {
              it.src = url[it.path];
              it.voice = it.voice ? url[it.voice] || null : null;
              return it;
            });
          });
        });
    });
  }

  // ממיינים מהחדש לישן, לפי תאריך הצילום. תאריך משוער בלי חודש נכנס בסוף השנה שלו, ובלי תאריך בסוף הכול.
  // באותו יום: ההעלאה האחרונה קודם (הסדר מהשרת נשמר).
  function key(it) { return (it.date || (it.year ? it.year + "-" + String(it.month || 0).padStart(2, "0") : "")); }
  function year(it) { return it.date ? it.date.slice(0, 4) : String(it.year || "בלי תאריך"); }
  function month(it) { var m = it.date ? +it.date.slice(5, 7) : it.month; return m ? MONTHS[m - 1] : "חודש לא ידוע"; }
  function dateText(it) {
    if (it.date && it.date_exact !== false) { var d = it.date.split("-"); return +d[2] + " ב" + MONTHS[+d[1] - 1] + " " + d[0]; }
    if (it.month && it.year) return "בערך " + MONTHS[it.month - 1] + " " + it.year;
    if (it.year) return "בערך " + it.year;
    return "תאריך לא ידוע";
  }

  function summary(items) {
    var c = { image: 0, video: 0, document: 0, chat: 0 };
    items.forEach(function (it) { c[it.type] = (c[it.type] || 0) + 1; });
    var parts = [];
    if (c.image) parts.push(c.image === 1 ? "תמונה אחת" : c.image + " תמונות");
    if (c.video) parts.push(c.video === 1 ? "סרטון אחד" : c.video + " סרטונים");
    if (c.document) parts.push(c.document === 1 ? "מסמך אחד" : c.document + " מסמכים");
    if (c.chat) parts.push(c.chat === 1 ? "צ'אט אחד" : c.chat + " צ'אטים");
    return parts.join(", ") || "עוד אין פריטים";
  }

  function render() {
    var tl = $("timeline"); tl.innerHTML = "";
    $("summary").textContent = summary(all);
    if (!list.length) { tl.innerHTML = '<div class="empty">' + (all.length ? "לא נמצא כלום. נסו מילה אחרת." : "עוד אין כאן תמונות") + "</div>"; return; }
    var lastY = null, lastM = null, grid = null;
    list.forEach(function (it, i) {
      var y = year(it), m = month(it);
      if (y !== lastY) { tl.appendChild(el("div", "year", String(y))); lastY = y; lastM = null; }
      if (m !== lastM) { tl.appendChild(el("div", "month", m)); grid = el("div", "grid"); tl.appendChild(grid); lastM = m; }
      var b = el("button", "cell"); b.type = "button"; b.setAttribute("aria-label", (it.title ? it.title + ", " : "") + dateText(it));
      if (it.type === "video") { var v = document.createElement("video"); v.src = it.src + "#t=0.1"; v.muted = true; v.preload = "metadata"; v.playsInline = true; b.appendChild(v); b.appendChild(el("span", "play", "▶")); }
      else if (it.type === "document") { var d = el("div", "doc"); d.appendChild(el("b", "", "📄")); d.appendChild(el("span", "", it.title || "מסמך")); b.appendChild(d); }
      else if (it.type === "chat") { var c = el("div", "chatcell"); c.appendChild(el("b", "", "💬")); c.appendChild(el("span", "", it.title || "צ'אט")); b.appendChild(c); }
      else { var im = document.createElement("img"); im.src = it.thumb || it.src; im.alt = it.note || ""; im.loading = "lazy"; b.appendChild(im); }
      if (it.date_exact === false || !it.date) b.appendChild(el("span", "approx", "בערך"));
      b.onclick = function () { open(i); };
      grid.appendChild(b);
    });
  }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // ---------- חיפוש ----------
  var qTimer = null, qSeq = 0;
  $("q").oninput = function () { clearTimeout(qTimer); qTimer = setTimeout(search, 350); };
  $("q").onkeydown = function (e) { if (e.key === "Enter") { clearTimeout(qTimer); search(); this.blur(); } };
  function localMatch(it, q) {
    var hay = [it.name, it.note, it.title, dateText(it), year(it), month(it)].join(" ").toLowerCase();
    return hay.indexOf(q.toLowerCase()) >= 0;
  }
  function search() {
    var q = $("q").value.trim(), seq = ++qSeq;
    if (!q) { list = all; $("q-info").hidden = true; render(); return; }
    var server = LIVE ? AUTH.rpc(CFG.searchFn || "search_archive", { q: q }).catch(function () { return []; }) : Promise.resolve([]);
    server.then(function (paths) {
      if (seq !== qSeq) return;
      var hit = {};
      (paths || []).forEach(function (p) { hit[typeof p === "string" ? p : p[CFG.searchFn || "search_archive"]] = 1; });
      list = all.filter(function (it) { return hit[it.path] || localMatch(it, q); });
      $("q-info").textContent = list.length ? "נמצאו " + list.length : "";
      $("q-info").hidden = !list.length;
      render();
    });
  }

  // ---------- צפייה ----------
  function open(i) {
    cur = i; var it = list[i], media = $("media"); media.innerHTML = ""; media.className = "media";
    if (it.type === "video") { var v = document.createElement("video"); v.src = it.src; v.controls = true; v.playsInline = true; media.appendChild(v); }
    else if (it.type === "document") {
      var box = el("div", "doc-open"); box.appendChild(el("div", "icon", "📄")); box.appendChild(el("div", "name", it.title || "מסמך"));
      var a = el("a", "", "פתיחת המסמך"); a.href = it.src; a.target = "_blank"; a.rel = "noopener"; box.appendChild(a);
      media.appendChild(box);
    } else if (it.type === "chat") {
      media.className = "media chat-media";
      media.appendChild(el("div", "empty", "טוען את השיחה…"));
      fetch(it.src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (data) {
        if (cur !== i || $("viewer").hidden) return;
        var box = document.createElement("div"); media.innerHTML = ""; media.appendChild(box);
        window.WhatsAppChat.render(box, data);
      }).catch(function () { media.innerHTML = ""; media.appendChild(el("div", "empty", "לא הצלחנו לטעון את השיחה")); });
    }
    else { var im = document.createElement("img"); im.src = it.src; im.alt = it.note || ""; media.appendChild(im); }
    $("v-date").textContent = (it.title && it.type !== "image" ? it.title + " · " : "") + dateText(it);
    $("v-note").textContent = it.note || "";
    $("v-name").textContent = it.name ? "שלח/ה: " + it.name : "";
    var au = $("v-voice"); au.hidden = !it.voice; if (it.voice) au.src = it.voice; else au.removeAttribute("src");
    $("rm-open").hidden = !(LIVE && it.path); $("rm-form").hidden = true; $("rm-done").hidden = true; $("rm-err").hidden = true;
    $("prev").disabled = i === 0; $("next").disabled = i === list.length - 1;
    $("viewer").hidden = false; document.body.style.overflow = "hidden";
  }
  function close() { $("viewer").hidden = true; $("media").innerHTML = ""; $("v-voice").pause(); document.body.style.overflow = ""; }
  $("close").onclick = close;

  // בקשה להסרה: נשמרת אצל איתן. רק הוא מחליט ומסיר.
  $("rm-open").onclick = function () { $("rm-open").hidden = true; $("rm-form").hidden = false; $("rm-reason").focus(); };
  $("rm-cancel").onclick = function () { $("rm-form").hidden = true; $("rm-open").hidden = false; };
  $("rm-form").onsubmit = function (e) {
    e.preventDefault();
    var it = list[cur], btn = $("rm-send");
    btn.disabled = true; $("rm-err").hidden = true;
    AUTH.headers({ "Content-Type": "application/json", "Prefer": "return=minimal" }).then(function (headers) {
      return fetch(base + "/rest/v1/" + (CFG.removalsTable || "removal_requests"), {
        method: "POST", headers: headers,
        body: JSON.stringify({ path: it.path, reason: $("rm-reason").value.trim() || null, contact: $("rm-contact").value.trim() || null })
      });
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      $("rm-form").hidden = true; $("rm-done").hidden = false;
      $("rm-reason").value = ""; $("rm-contact").value = "";
    }).catch(function () { $("rm-err").hidden = false; }).then(function () { btn.disabled = false; });
  };
  $("prev").onclick = function () { if (cur > 0) open(cur - 1); };
  $("next").onclick = function () { if (cur < list.length - 1) open(cur + 1); };
  document.addEventListener("keydown", function (e) { if (!$("viewer").hidden && e.key === "Escape") close(); });
})();
