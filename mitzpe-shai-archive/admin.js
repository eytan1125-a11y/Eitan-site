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
    loadPending(); loadRemovals(); loadDrive();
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
})();
