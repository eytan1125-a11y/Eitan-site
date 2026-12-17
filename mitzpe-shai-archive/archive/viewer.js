(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG || {};
  var MONTHS = ["ינואר","פברואר","מרץ","אפריל","מאי","יוני","יולי","אוגוסט","ספטמבר","אוקטובר","נובמבר","דצמבר"];
  var $ = function (id) { return document.getElementById(id); };
  var list = [], cur = 0;

  document.title = CFG.siteName || document.title;
  document.querySelectorAll("[data-site-name]").forEach(function (el) { el.textContent = CFG.siteName; });
  document.querySelectorAll("[data-hero]").forEach(function (el) { el.src = "../" + CFG.heroImage; el.alt = CFG.heroAlt || ""; });

  // כשהמחסן מחובר: רק פריטים שאיתן אישר, עם קישורים זמניים לקבצים. אחרת: קובץ ההדגמה.
  var LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  if (!LIVE) $("demo-banner").hidden = false;

  (LIVE ? loadLive() : fetch("demo.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) { return d.items || []; }))
    .then(function (items) {
      list = items.slice().sort(function (a, b) { return key(a) < key(b) ? -1 : 1; });
      render();
    }).catch(function () {
      $("timeline").innerHTML = '<div class="empty">לא הצלחנו לטעון את הארכיון. נסו שוב עוד מעט.</div>';
    });

  function loadLive() {
    var base = CFG.supabaseUrl.replace(/\/$/, "");
    var headers = { "apikey": CFG.supabaseAnonKey };
    if (/^eyJ/.test(CFG.supabaseAnonKey)) headers.Authorization = "Bearer " + CFG.supabaseAnonKey;
    return fetch(base + "/rest/v1/archive_items?select=path,type,date,date_exact,year,month,name,note,voice&order=date.asc.nullslast", { headers: headers, cache: "no-store" })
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
  }

  // ממיינים מהישן לחדש. תאריך משוער בלי חודש נכנס בתחילת השנה.
  function key(it) { return (it.date || (it.year ? it.year + "-" + String(it.month || 0).padStart(2, "0") : "9999")); }
  function year(it) { return it.date ? it.date.slice(0, 4) : (it.year || "בלי תאריך"); }
  function month(it) { var m = it.date ? +it.date.slice(5, 7) : it.month; return m ? MONTHS[m - 1] : "חודש לא ידוע"; }
  function dateText(it) {
    if (it.date && it.date_exact !== false) { var d = it.date.split("-"); return +d[2] + " ב" + MONTHS[+d[1] - 1] + " " + d[0]; }
    if (it.month && it.year) return "בערך " + MONTHS[it.month - 1] + " " + it.year;
    if (it.year) return "בערך " + it.year;
    return "תאריך לא ידוע";
  }

  function render() {
    var tl = $("timeline"); tl.innerHTML = "";
    var n = list.length;
    $("summary").textContent = n === 1 ? "פריט אחד" : n + " תמונות וסרטונים";
    if (!n) { tl.innerHTML = '<div class="empty">עוד אין כאן תמונות</div>'; return; }
    var lastY = null, lastM = null, grid = null;
    list.forEach(function (it, i) {
      var y = year(it), m = month(it);
      if (y !== lastY) { tl.appendChild(el("div", "year", String(y))); lastY = y; lastM = null; }
      if (m !== lastM) { tl.appendChild(el("div", "month", m)); grid = el("div", "grid"); tl.appendChild(grid); lastM = m; }
      var b = el("button", "cell"); b.type = "button"; b.setAttribute("aria-label", dateText(it));
      if (it.type === "video") { var v = document.createElement("video"); v.src = it.src + "#t=0.1"; v.muted = true; v.preload = "metadata"; v.playsInline = true; b.appendChild(v); b.appendChild(el("span", "play", "▶")); }
      else { var im = document.createElement("img"); im.src = it.thumb || it.src; im.alt = it.note || ""; im.loading = "lazy"; b.appendChild(im); }
      if (it.date_exact === false || !it.date) b.appendChild(el("span", "approx", "בערך"));
      b.onclick = function () { open(i); };
      grid.appendChild(b);
    });
  }

  function el(tag, cls, text) { var e = document.createElement(tag); e.className = cls; if (text != null) e.textContent = text; return e; }

  function open(i) {
    cur = i; var it = list[i], media = $("media"); media.innerHTML = "";
    if (it.type === "video") { var v = document.createElement("video"); v.src = it.src; v.controls = true; v.playsInline = true; media.appendChild(v); }
    else { var im = document.createElement("img"); im.src = it.src; im.alt = it.note || ""; media.appendChild(im); }
    $("v-date").textContent = dateText(it);
    $("v-note").textContent = it.note || "";
    $("v-name").textContent = it.name ? "שלח/ה: " + it.name : "";
    var a = $("v-voice"); a.hidden = !it.voice; if (it.voice) a.src = it.voice; else a.removeAttribute("src");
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
    var headers = { "apikey": CFG.supabaseAnonKey, "Content-Type": "application/json", "Prefer": "return=minimal" };
    if (/^eyJ/.test(CFG.supabaseAnonKey)) headers.Authorization = "Bearer " + CFG.supabaseAnonKey;
    fetch(CFG.supabaseUrl.replace(/\/$/, "") + "/rest/v1/removal_requests", {
      method: "POST", headers: headers,
      body: JSON.stringify({ path: it.path, reason: $("rm-reason").value.trim() || null, contact: $("rm-contact").value.trim() || null })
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
