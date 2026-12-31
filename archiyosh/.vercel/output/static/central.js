// הדף המרכזי: כל הארכיונים, כניסה לכל אחד, ופתיחת יישוב חדש.
(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG, AUTH = window.ArchiveAuth, base = CFG.supabaseUrl;
  var $ = function (id) { return document.getElementById(id); };
  var SLUG = /^[a-z][a-z0-9-]{1,30}$/, RESERVED = ["site", "page", "api", "admin", "archive"];
  var sites = [];

  AUTH.ready.then(function (me) {
    if (!me.admin) { $("not-admin").hidden = false; return; }
    $("area").hidden = false;
    load();
  });

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function count(n, one, many) { return n === 1 ? one : n + " " + many; }
  function link(s) { return s.url ? s.url + "/" : location.origin + "/" + s.slug + "/"; }
  function hero(s) { return !s.hero ? "/site/default.jpg" : /^https:/.test(s.hero) ? s.hero : base + "/storage/v1/object/public/site-heroes/" + s.hero; }

  function load() {
    return AUTH.rpc("sites_overview").then(function (rows) { sites = rows; draw(); })
      .catch(function () { $("list").textContent = "לא הצלחנו לטעון את הרשימה. נסה לרענן את הדף."; });
  }

  function draw() {
    var box = $("list"); box.innerHTML = "";
    sites.forEach(function (s) {
      var card = el("section", "project"), open = el("a", "project-open"), img = el("img"), text = el("div", "project-text");
      open.href = link(s);
      img.src = hero(s); img.alt = "";
      text.appendChild(el("div", "project-name", s.name));
      text.appendChild(el("div", "project-sub", s.items ? count(s.items, "פריט אחד", "פריטים") + ", האחרון ב-" + new Date(s.last).toLocaleDateString("he-IL") : "עוד אין פריטים"));
      // "נסיון" פתוח לכל מי שנכנס עם Google, אז אין לו רשימה
      if (s.slug !== "nisayon") text.appendChild(el("div", "project-sub", s.people ? count(s.people, "אדם אחד ברשימה", "אנשים ברשימה") : "עוד אין אנשים ברשימה"));
      open.appendChild(img); open.appendChild(text); card.appendChild(open);
      if (s.waiting) card.appendChild(el("div", "project-wait", count(s.waiting, "דבר אחד מחכה לך בניהול", "דברים מחכים לך בניהול")));
      var row = el("div", "row"), copy = el("button", "btn-s solid", "העתקת קישור"), admin = el("a", "btn-s", "ניהול");
      copy.type = "button";
      copy.onclick = function () {
        navigator.clipboard.writeText(link(s)).then(function () { copy.textContent = "הועתק"; setTimeout(function () { copy.textContent = "העתקת קישור"; }, 2000); },
          function () { prompt("הקישור:", link(s)); });
      };
      admin.href = link(s) + "admin";
      row.appendChild(copy); row.appendChild(admin); card.appendChild(row);
      box.appendChild(card);
    });
  }

  // ---------- יישוב חדש ----------
  function fail(t) { $("n-err").textContent = t; $("n-err").hidden = !t; }
  function toggle(on) { $("new").hidden = !on; $("new-open").hidden = on; fail(""); if (on) { $("n-name").focus(); preview(); } }
  function preview() { $("n-link").textContent = location.origin + "/" + ($("n-slug").value || "..."); }
  $("new-open").onclick = function () { toggle(true); };
  $("n-cancel").onclick = function () { toggle(false); };
  $("n-slug").oninput = function () { this.value = this.value.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, ""); preview(); };

  // מקטינים את התמונה בדפדפן לפני השליחה
  function shrink(file) {
    return createImageBitmap(file, { imageOrientation: "from-image" }).then(function (bmp) {
      var k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (res) { c.toBlob(res, "image/jpeg", 0.8); });
    });
  }
  function uploadHero(slug, file) {
    var name = slug + "-" + Date.now() + ".jpg";
    return shrink(file).then(function (blob) {
      return AUTH.headers({ "Content-Type": "image/jpeg" }).then(function (h) {
        return fetch(base + "/storage/v1/object/site-heroes/" + name, { method: "POST", headers: h, body: blob });
      });
    }).then(function (r) { if (!r.ok) throw new Error(r.status); return name; });
  }

  $("new").onsubmit = function (e) {
    e.preventDefault();
    var name = $("n-name").value.trim(), slug = $("n-slug").value.replace(/^-+|-+$/g, ""), file = $("n-hero").files[0], save = $("n-save");
    if (name.length < 2 || name === "ארכיון") return fail("צריך לכתוב את שם היישוב.");
    if (!SLUG.test(slug) || RESERVED.indexOf(slug) >= 0) return fail("הקישור צריך להתחיל באות באנגלית, ולהיות באורך 2 תווים לפחות.");
    if (sites.some(function (s) { return s.slug === slug; })) return fail("כבר יש ארכיון עם הקישור הזה.");
    save.disabled = true; fail("");
    (file ? uploadHero(slug, file).catch(function () { throw new Error("hero"); }) : Promise.resolve(null)).then(function (hero) {
      return AUTH.headers({ "Content-Type": "application/json", Prefer: "return=minimal" }).then(function (h) {
        return fetch(base + "/rest/v1/sites", { method: "POST", headers: h, body: JSON.stringify({ slug: slug, name: name, hero: hero }) });
      });
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      $("new").reset(); toggle(false);
      return load();
    }).catch(function (err) {
      fail(err.message === "hero" ? "התמונה לא עלתה. נסה תמונה אחרת, או בלי תמונה." : "האתר לא נפתח. בדוק את האינטרנט ונסה שוב.");
    }).then(function () { save.disabled = false; });
  };
})();
