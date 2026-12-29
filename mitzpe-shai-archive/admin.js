// דף הניהול של איתן: מי ברשימה, צ'אטים שמחכים לאישור, בקשות הסרה.
(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG || {};
  var AUTH = window.ArchiveAuth;
  var base = (CFG.supabaseUrl || "").replace(/\/$/, "");
  var $ = function (id) { return document.getElementById(id); };
  var EMAIL = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  var ITEMS = "/rest/v1/" + (CFG.itemsTable || "archive_items"), REMOVALS = "/rest/v1/" + (CFG.removalsTable || "removal_requests");
  // אתר של יישוב: אותן טבלאות לכל היישובים, אז מסננים לפי היישוב
  var SITE = CFG.site ? "&site=eq." + CFG.site : "", MEMBERS = "/rest/v1/" + (CFG.membersTable || "archive_members");
  var members = [], me = null;

  if (!AUTH || !AUTH.live) { $("not-admin").hidden = false; $("not-admin").textContent = "המחסן לא מחובר (גרסת הדגמה)."; return; }

  AUTH.ready.then(function (m) {
    me = m;
    if (!m.admin) { $("not-admin").hidden = false; return; }
    $("admin-area").hidden = false;
    // אתר שפתוח לכולם: אין רשימת מורשים לנהל
    if (CFG.openToAll) document.querySelectorAll("[data-members]").forEach(function (s) { s.hidden = true; }); else loadMembers();
    loadPending(); loadRemovals(); loadDrive(); loadDupes();
  });

  function api(path, opts) {
    opts = opts || {};
    return AUTH.headers(Object.assign({ "Content-Type": "application/json" }, opts.headers || {})).then(function (h) {
      return fetch(base + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: "no-store" });
    }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; }); });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(text, solid, fn) { var b = el("button", "btn-s" + (solid ? " solid" : ""), text); b.type = "button"; b.onclick = fn; return b; }
  function sign(paths) { return window.ArchiveStore.sign(paths, 3600); }
  function fmt(iso) { var d = new Date(iso); return d.toLocaleDateString("he-IL") + " " + d.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" }); }

  // ---------- המחסן בדרייב ----------
  var STORE = window.ArchiveStore;
  var BACK = { ok: "דרייב מחובר. מעכשיו קבצים חדשים נשמרים בו.", cancelled: "החיבור בוטל.", failed: "החיבור לא הצליח. נסה שוב.",
    no_permission: "Google לא קיבל את האישור לשמור קבצים. נסה שוב, וסמן את התיבה של Google Drive.",
    other_account: "זה חשבון אחר מזה שהקבצים כבר שמורים בו. צריך להתחבר עם אותו חשבון." };
  var WHY = { not_connected: "דרייב עוד לא מחובר. הקבצים נשמרים בינתיים במחסן הרגיל.", reconnect: "החיבור לדרייב נותק, והתמונות ששמורות בו לא מוצגות. צריך לחבר מחדש.",
    full: "הדרייב כמעט מלא. קבצים חדשים נשמרים בינתיים במחסן הרגיל." };
  function gb(n) { return (n / 1073741824).toFixed(1) + "GB"; }
  function say(t) { $("drive-msg").textContent = t; $("drive-msg").hidden = !t; }
  function loadDrive() {
    if (!STORE.hasDrive || CFG.site) return; // החיבור לדרייב אחד לכולם, ומנוהל במצפה שי
    $("drive-card").hidden = false;
    var back = new URLSearchParams(location.search).get("drive");
    if (back) { say(BACK[back] || ""); history.replaceState(null, "", location.pathname); }
    return STORE.drive("status").then(function (s) {
      var up = s.connected || s.reason === "full";
      $("drive-text").textContent = (s.connected ? "מחובר. " + s.files + " קבצים של האתר שמורים בדרייב." : WHY[s.reason] || "לא הצלחנו לבדוק את דרייב. נסה לרענן את הדף.") +
        (s.limit ? " תפוס בכל החשבון: " + gb(s.used) + " מתוך " + gb(s.limit) + "." : "");
      $("drive-connect").hidden = up;
      $("drive-move").hidden = !(s.connected && s.waiting);
      $("drive-move").textContent = "להעתיק לדרייב " + s.waiting + " קבצים קיימים";
    }).catch(function () { $("drive-text").textContent = "לא הצלחנו לבדוק את דרייב. נסה לרענן את הדף."; });
  }
  $("drive-connect").onclick = function () {
    var b = this; b.disabled = true; say("");
    STORE.drive("connect", {}).then(function (r) { location.href = r.url; }).catch(function (e) {
      b.disabled = false; say(e.message === "no_client" ? "חסרה עוד הגדרה אחת לפני שאפשר לחבר." : "לא הצלחנו להתחיל את החיבור. נסה שוב.");
    });
  };
  $("drive-move").onclick = function () {
    var b = this; b.disabled = true;
    (function next() {
      return STORE.drive("migrate", {}).then(function (r) { if (r.left) { say("מעתיק… נשארו " + r.left); return next(); } });
    })().then(function () { say("הכול הועתק. העותק הישן נשאר כגיבוי."); }, function () { say("ההעתקה נעצרה באמצע. אפשר ללחוץ שוב והיא תמשיך."); })
      .then(function () { b.disabled = false; loadDrive(); });
  };

  // ---------- הוספת אנשים ----------
  function found(text) {
    var seen = {}; (text.match(EMAIL) || []).forEach(function (e) { seen[e.toLowerCase()] = 1; }); return Object.keys(seen);
  }
  $("paste").oninput = function () {
    var f = found(this.value); $("add-msg").hidden = true;
    $("paste-count").textContent = f.length ? (f.length === 1 ? "נמצאה כתובת אחת" : "נמצאו " + f.length + " כתובות") : "";
  };
  $("add").onclick = function () {
    var text = $("paste").value, f = found(text), b = this;
    if (!f.length) { $("add-msg").hidden = false; $("add-msg").textContent = "לא מצאנו כתובות מייל בטקסט."; return; }
    b.disabled = true;
    (CFG.site ? AUTH.rpc("site_add_members", { p_site: CFG.site, pasted: text }) : AUTH.rpc("add_members", { pasted: text })).then(function (r) {
      var added = r.added, already = r.found - r.added;
      var t = added === 1 ? "נוספה כתובת אחת." : "נוספו " + added + " כתובות.";
      if (already) t += " " + (already === 1 ? "כתובת אחת כבר הייתה ברשימה." : already + " כבר היו ברשימה.");
      $("add-msg").textContent = t; $("add-msg").hidden = false;
      $("paste").value = ""; $("paste-count").textContent = "";
      loadMembers();
    }).catch(function () { $("add-msg").hidden = false; $("add-msg").textContent = "ההוספה לא הצליחה. נסו שוב."; })
      .then(function () { b.disabled = false; });
  };

  // ---------- רשימה ----------
  function loadMembers() {
    api(MEMBERS + "?select=*&order=email.asc" + SITE).then(function (rows) { members = rows || []; drawMembers(); });
  }
  $("m-filter").oninput = drawMembers;
  function drawMembers() {
    var q = $("m-filter").value.trim().toLowerCase(), box = $("members"); box.innerHTML = "";
    $("m-count").textContent = "(" + members.length + ")";
    members.filter(function (m) { return !q || m.email.indexOf(q) >= 0; }).forEach(function (m) {
      var row = el("div", "member"); row.appendChild(el("span", "em", m.email));
      if (m.is_admin) row.appendChild(el("span", "tag", "מנהל"));
      else {
        var x = el("button", "", "הסרה"); x.type = "button";
        x.onclick = function () {
          if (!confirm("להסיר את " + m.email + " מהרשימה? הוא לא יוכל להיכנס לארכיון.")) return;
          api(MEMBERS + "?email=eq." + encodeURIComponent(m.email) + SITE, { method: "DELETE" }).then(loadMembers);
        };
        row.appendChild(x);
      }
      box.appendChild(row);
    });
  }

  // ---------- צ'אטים שמחכים ----------
  function loadPending() {
    var box = $("pending");
    api(ITEMS + "?select=id,path,title,name,note,date,created_at&type=eq.chat&status=eq.pending&order=created_at.asc" + SITE).then(function (rows) {
      box.innerHTML = "";
      if (!rows.length) { box.appendChild(el("div", "empty-note", "אין צ'אטים שמחכים.")); return; }
      rows.forEach(function (it) {
        var card = el("div", "item");
        card.appendChild(el("div", "item-head", it.title || "צ'אט"));
        card.appendChild(el("div", "item-sub", "נשלח " + fmt(it.created_at) + (it.name ? " על ידי " + it.name : "") + (it.note ? " · " + it.note : "")));
        var view = el("div"); card.appendChild(view);
        var row = el("div", "row");
        row.appendChild(btn("להציג", false, function () {
          view.textContent = "טוען…";
          sign([it.path]).then(function (u) { return fetch(u[it.path]); }).then(function (r) { return r.json(); })
            .then(function (data) { view.textContent = ""; window.WhatsAppChat.render(view, data); })
            .catch(function () { view.textContent = "לא הצלחנו לטעון."; });
        }));
        row.appendChild(btn("לפרסם בארכיון", true, function () { setStatus(it, "approved", card, "פורסם בארכיון."); }));
        row.appendChild(btn("להסתיר", false, function () { setStatus(it, "hidden", card, "הוסתר. הוא נשאר שמור, ורק אתה יכול לראות אותו."); }));
        card.appendChild(row);
        box.appendChild(card);
      });
    });
  }
  function setStatus(it, status, card, done) {
    api(ITEMS + "?id=eq." + it.id, { method: "PATCH", body: { status: status }, headers: { Prefer: "return=minimal" } })
      .then(function () { card.innerHTML = ""; card.appendChild(el("div", "ok-msg", (it.title || "") + ": " + done)); })
      .catch(function () { alert("לא הצלחנו לשמור. נסו שוב."); });
  }

  // ---------- בקשות הסרה ----------
  function loadRemovals() {
    var box = $("removals");
    api(REMOVALS + "?select=id,path,reason,contact,requested_by,created_at&status=eq.new&order=created_at.asc" + SITE).then(function (rows) {
      box.innerHTML = "";
      if (!rows.length) { box.appendChild(el("div", "empty-note", "אין בקשות חדשות.")); return; }
      sign(rows.map(function (r) { return r.path; })).then(function (u) {
        rows.forEach(function (rq) {
          var card = el("div", "item");
          if (u[rq.path] && /\.(jpe?g|png|webp|heic|gif)$/i.test(rq.path)) { var im = el("img"); im.src = u[rq.path]; im.alt = ""; card.appendChild(im); }
          else if (u[rq.path]) { var a = el("a", "", "לפתוח את הפריט"); a.href = u[rq.path]; a.target = "_blank"; card.appendChild(a); }
          card.appendChild(el("div", "item-head", rq.reason || "בלי סיבה"));
          card.appendChild(el("div", "item-sub", fmt(rq.created_at) + (rq.requested_by ? " · " + rq.requested_by : "") + (rq.contact ? " · " + rq.contact : "")));
          var row = el("div", "row");
          row.appendChild(btn("להסיר מהארכיון", true, function () {
            api(ITEMS + "?path=eq." + encodeURIComponent(rq.path), { method: "PATCH", body: { status: "hidden" }, headers: { Prefer: "return=minimal" } })
              .then(function () { return api(REMOVALS + "?id=eq." + rq.id, { method: "PATCH", body: { status: "removed" }, headers: { Prefer: "return=minimal" } }); })
              .then(function () { card.innerHTML = ""; card.appendChild(el("div", "ok-msg", "הוסר מהארכיון (נשאר שמור אצלך).")); })
              .catch(function () { alert("לא הצלחנו לשמור. נסו שוב."); });
          }));
          row.appendChild(btn("להשאיר", false, function () {
            api(REMOVALS + "?id=eq." + rq.id, { method: "PATCH", body: { status: "kept" }, headers: { Prefer: "return=minimal" } })
              .then(function () { card.innerHTML = ""; card.appendChild(el("div", "ok-msg", "נשאר בארכיון.")); });
          }));
          card.appendChild(row);
          box.appendChild(card);
        });
      });
    });
  }

  // ---------- תמונות כפולות ----------
  var PRINTS = "/rest/v1/photo_prints", D = window.PhotoDupes;
  // מסד הנתונים מחזיר עד 1000 שורות בכל פעם
  function allRows(path, from) {
    from = from || 0;
    return api(path + "&limit=1000&offset=" + from).then(function (r) { return r.length < 1000 ? r : allRows(path, from + 1000).then(function (m) { return r.concat(m); }); });
  }
  $("dupes-again").onclick = loadDupes;
  function dupesSay(t) { $("dupes-msg").textContent = t; $("dupes-msg").hidden = !t; }
  function loadDupes() {
    var failed = 0, photos, url;
    $("dupes-again").hidden = true; $("dupes").innerHTML = ""; dupesSay("בודקים…");
    Promise.all([
      allRows(ITEMS + "?select=id,path,name,note,voice,date,date_exact,year,month,created_at&type=eq.image&status=eq.approved&order=id.asc" + SITE),
      allRows(PRINTS + "?select=path,print,w,h,differs_from&path=like." + (CFG.site ? "inbox/" + CFG.site + "__*" : "inbox/*") + "&order=path.asc")
    ]).then(function (r) {
      var known = {}; r[1].forEach(function (p) { known[p.path] = p; });
      photos = r[0]; photos.forEach(function (it) { Object.assign(it, known[it.path] || {}); });
      return photos.length ? sign(photos.map(function (it) { return it.path; })) : {};
    }).then(function (u) {
      url = u;
      // רק תמונות חדשות. כל תמונה נבדקת פעם אחת, והתוצאה נשמרת
      var fresh = photos.filter(function (it) { return !it.print; }), n = 0;
      return fresh.reduce(function (p, it) {
        return p.then(function () {
          dupesSay("בודקים תמונות חדשות… " + (++n) + " מתוך " + fresh.length);
          return fetch(url[it.path]).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(D.print)
            .then(function (f) {
              Object.assign(it, f);
              return api(PRINTS + "?on_conflict=path", { method: "POST", body: { path: it.path, print: f.print, w: f.w, h: f.h }, headers: { Prefer: "return=minimal,resolution=ignore-duplicates" } })
                .catch(function (e) { console.warn("print", e); }); // לא נשמר: ייבדק שוב בפעם הבאה
            }, function (e) { console.warn("photo", it.path, e); failed++; });
        });
      }, Promise.resolve());
    }).then(function () {
      var groups = D.groups(photos.filter(function (it) { return it.print; }));
      var t = groups.length ? (groups.length === 1 ? "מצאנו קבוצה אחת של תמונות דומות מאוד." : "מצאנו " + groups.length + " קבוצות של תמונות דומות מאוד.") + " מה להוריד?" : "לא מצאנו תמונות כפולות.";
      if (failed) t += " " + (failed === 1 ? "תמונה אחת לא הצלחנו לבדוק." : failed + " תמונות לא הצלחנו לבדוק.");
      dupesSay(t);
      groups.forEach(function (g) { $("dupes").appendChild(dupeCard(g, url)); });
    }).catch(function (e) { console.warn("dupes", e); dupesSay("לא הצלחנו לבדוק כפילויות. נסה שוב."); })
      .then(function () { $("dupes-again").hidden = false; });
  }

  function itemDate(it) {
    if (it.date) return (it.date_exact === false ? "בערך " : "") + it.date.split("-").reverse().map(Number).join(".");
    return it.year ? "בערך " + (it.month ? it.month + "." : "") + it.year : "בלי תאריך";
  }
  function dupeCard(g, url) {
    var card = el("div", "item"), pair = el("div", "dupes-pair"), left = g.length;
    var top = Math.max.apply(null, g.map(function (it) { return it.w * it.h; })), low = Math.min.apply(null, g.map(function (it) { return it.w * it.h; }));
    var keep = btn(g.length === 2 ? "להשאיר את שתיהן" : "להשאיר את כולן", false, function () {
      keep.disabled = true;
      var paths = g.map(function (it) { return it.path; });
      Promise.all(g.map(function (it) {
        var list = (it.differs_from || []).concat(paths.filter(function (p) { return p !== it.path && (it.differs_from || []).indexOf(p) < 0; }));
        return api(PRINTS + "?path=eq." + encodeURIComponent(it.path), { method: "PATCH", body: { differs_from: list }, headers: { Prefer: "return=minimal" } });
      })).then(function () { card.innerHTML = ""; card.appendChild(el("div", "ok-msg", "נשארות בארכיון. לא נשאל עליהן שוב.")); })
        .catch(function () { keep.disabled = false; alert("לא הצלחנו לשמור. נסו שוב."); });
    });
    g.forEach(function (it) {
      var box = el("div", "dupe"), a = el("a"), im = el("img");
      a.href = url[it.path]; a.target = "_blank"; a.rel = "noopener"; im.src = url[it.path]; im.alt = "לפתוח בגדול"; a.appendChild(im); box.appendChild(a);
      if (top > low * 1.1 && it.w * it.h === top) box.appendChild(el("div", "dupe-best", "הכי חדה"));
      box.appendChild(el("div", "item-sub", itemDate(it) + (it.name ? " · " + it.name : "")));
      if (it.note) box.appendChild(el("div", "dupe-note", it.note));
      if (it.voice) box.appendChild(el("div", "item-sub", "יש הקלטה"));
      var down = false, b = btn("להוריד", true, function () {
        b.disabled = true;
        api(ITEMS + "?id=eq." + it.id, { method: "PATCH", body: { status: down ? "approved" : "hidden" }, headers: { Prefer: "return=minimal" } }).then(function () {
          down = !down; left += down ? -1 : 1;
          box.classList.toggle("down", down); b.textContent = down ? "להחזיר" : "להוריד"; b.classList.toggle("solid", !down);
          sync();
        }).catch(function () { alert("לא הצלחנו לשמור. נסו שוב."); }).then(function () { b.disabled = false; sync(); });
      });
      b.isDown = function () { return down; };
      box.appendChild(b); pair.appendChild(box); it.btn = b;
    });
    // האחרונה שנשארה לא יורדת מכאן, כדי שלא ייעלמו כולן בטעות
    function sync() {
      g.forEach(function (it) { if (!it.btn.isDown()) it.btn.hidden = left === 1; });
      keep.hidden = left < g.length;
    }
    card.appendChild(pair); card.appendChild(keep);
    return card;
  }
})();
