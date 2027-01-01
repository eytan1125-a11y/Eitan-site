// כניסה לארכיון: חשבון Google או קישור למייל. רק מי שאיתן הוסיף לרשימה נכנס.
// כל דף קורא ל-ArchiveAuth.ready, שמחזיר { email, member, admin } או מציג מסך כניסה.
(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG || {};
  var LIVE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
  var A = window.ArchiveAuth = { live: LIVE, client: null, me: null };
  var base = (CFG.supabaseUrl || "").replace(/\/$/, "");
  var root = CFG.root || ""; // אתר של יישוב יושב בתוך תיקייה: /<יישוב>
  var heroSrc = root + "/" + (CFG.heroImage || "hill.jpg");

  if (!LIVE) {
    A.ready = Promise.resolve({ demo: true, member: true, admin: false });
    A.headers = function (extra) { return Promise.resolve(Object.assign({}, extra || {})); };
    return;
  }

  var client = A.client = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { flowType: "implicit", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  A.token = function () {
    return client.auth.getSession().then(function (r) { return r.data.session ? r.data.session.access_token : null; });
  };
  A.headers = function (extra) {
    return A.token().then(function (t) {
      var h = { apikey: CFG.supabaseAnonKey };
      if (t) h.Authorization = "Bearer " + t;
      return Object.assign(h, extra || {});
    });
  };
  A.rpc = function (fn, args) {
    return A.headers({ "Content-Type": "application/json" }).then(function (h) {
      return fetch(base + "/rest/v1/rpc/" + fn, { method: "POST", headers: h, body: JSON.stringify(args || {}) });
    }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.status === 204 ? null : r.json(); });
  };
  A.name = function () {
    return client.auth.getSession().then(function (r) {
      var u = r.data.session && r.data.session.user, md = (u && u.user_metadata) || {};
      return md.full_name || md.name || "";
    });
  };
  A.signOut = function () { return client.auth.signOut().then(function () { location.reload(); }); };

  // שגיאה שחזרה מ-Google בכתובת
  var urlErr = /error_description=([^&]+)/.exec(location.hash + "&" + location.search);

  // הדף עצמו צריך להיות מוכן לפני שמציירים עליו
  var dom = new Promise(function (r) { if (document.readyState !== "loading") r(); else document.addEventListener("DOMContentLoaded", r); });

  A.ready = new Promise(function (resolve) {
    dom.then(function () { return client.auth.getSession(); }).then(function (r) {
      if (!r.data.session) { showLogin(urlErr ? "הכניסה לא הצליחה. נסו שוב." : ""); return; }
      return A.rpc(CFG.whoamiFn || "whoami", CFG.site && { p_site: CFG.site }).then(function (me) {
        A.me = me;
        if (!me || !me.member) { showNotListed(me && me.email); return; }
        if (/access_token=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
        // אתר תצוגה: רק המנהל מעלה, וכל השאר עוברים ישר לצפייה
        if (CFG.adminUploadsOnly && !me.admin) {
          document.body.classList.add("view-only");
          if (!/^\/(archive|admin)/.test(location.pathname.slice(root.length))) { location.replace(root + "/archive/"); return; }
        }
        userBar(me);
        resolve(me);
      });
    }).catch(function () { showLogin("לא הצלחנו להתחבר לארכיון. בדקו את האינטרנט ונסו שוב."); });
  });

  client.auth.onAuthStateChange(function (ev) { if (ev === "SIGNED_IN" && document.getElementById("gate")) location.reload(); });

  // ---------- מסכים ----------
  function gate() {
    var old = document.getElementById("gate"); if (old) old.remove();
    var g = document.createElement("div"); g.id = "gate"; g.className = "gate"; g.setAttribute("role", "main");
    g.innerHTML = '<img class="gate-hero" alt=""><div class="gate-body"><h1 class="gate-title"></h1><div class="gate-content"></div></div>';
    g.querySelector(".gate-hero").src = heroSrc;
    g.querySelector(".gate-title").textContent = CFG.siteName || "הארכיון";
    document.body.appendChild(g);
    document.body.classList.add("gated");
    return g.querySelector(".gate-content");
  }

  function showLogin(msg) {
    var c = gate();
    c.innerHTML =
      '<p class="gate-sub" id="g-text"></p>' +
      '<button type="button" id="g-google" class="gate-google"><svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg><span>כניסה עם חשבון Google</span></button>' +
      '<div class="gate-or">או</div>' +
      '<form id="g-mail" class="gate-mail"><label for="g-email">קבלת קישור כניסה למייל</label>' +
      '<input id="g-email" type="email" inputmode="email" autocomplete="email" placeholder="הכתובת שלך" required>' +
      '<button type="submit" class="gate-btn">שליחת קישור</button></form>' +
      '<div id="g-msg" class="gate-msg" role="status"></div>' +
      (CFG.central ? '' : '<p class="gate-privacy">בכניסה נשמרים המייל, השם ותמונת הפרופיל שלך, ' + (CFG.openToAll ? 'כדי לאפשר את הכניסה' : 'כדי לדעת מי מורשה') +
        '. <a href="' + root + '/privacy" target="_blank" rel="noopener">פרטיות ותנאי שימוש</a> · <a href="' + root + '/accessibility" target="_blank" rel="noopener">הצהרת נגישות</a></p>');
    c.querySelector("#g-text").textContent = CFG.loginText || "הארכיון פתוח רק לאנשים שאיתן הוסיף לרשימה. נכנסים פעם אחת, והטלפון זוכר.";
    var m = c.querySelector("#g-msg"); m.textContent = msg || "";
    // כל עוד Google לא הופעל ב-Supabase, מסתירים את הכפתור (אחרת מקבלים דף שגיאה)
    var gBtn = c.querySelector("#g-google"), gOr = c.querySelector(".gate-or");
    if (CFG.googleOnly) { gOr.hidden = true; c.querySelector("#g-mail").hidden = true; }
    else { gBtn.hidden = true; gOr.hidden = true; }
    if (!CFG.googleOnly) fetch(base + "/auth/v1/settings", { headers: { apikey: CFG.supabaseAnonKey } }).then(function (r) { return r.json(); })
      .then(function (s) { if (s && s.external && s.external.google) { gBtn.hidden = false; gOr.hidden = false; } }).catch(function () {});
    c.querySelector("#g-google").onclick = function () {
      m.textContent = "";
      client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: here(), queryParams: { prompt: "select_account" } } })
        .then(function (r) { if (r.error) m.textContent = CFG.googleOnly ? "הכניסה לא הצליחה. נסו שוב." : "הכניסה עם Google עוד לא מוכנה. נסו קישור למייל."; });
    };
    c.querySelector("#g-mail").onsubmit = function (e) {
      e.preventDefault();
      var email = c.querySelector("#g-email").value.trim().toLowerCase(), btn = c.querySelector(".gate-btn");
      if (!email) return;
      btn.disabled = true; m.textContent = "שולחים…";
      client.auth.signInWithOtp({ email: email, options: { emailRedirectTo: here(), shouldCreateUser: true } }).then(function (r) {
        btn.disabled = false;
        if (r.error) { m.textContent = /rate|limit/i.test(r.error.message) ? "נשלחו יותר מדי קישורים. נסו שוב בעוד שעה, או היכנסו עם Google." : "לא הצלחנו לשלוח למייל הזה. נסו להיכנס עם Google."; return; }
        m.textContent = "שלחנו קישור ל-" + email + ". פתחו את המייל בטלפון הזה ולחצו על הקישור.";
      });
    };
  }

  function showNotListed(email) {
    var c = gate();
    c.innerHTML = '<p class="gate-sub"></p><p class="gate-sub">אם אתם מהיישוב, בקשו מאיתן להוסיף את הכתובת הזו, ואז רעננו את הדף.</p>' +
      '<button type="button" class="gate-btn" id="g-out">כניסה עם חשבון אחר</button>';
    c.querySelector(".gate-sub").textContent = "נכנסת בתור " + (email || "") + ", אבל הכתובת הזו עוד לא ברשימה של הארכיון.";
    c.querySelector("#g-out").onclick = A.signOut;
  }

  function userBar(me) {
    var bar = document.createElement("div"); bar.className = "userbar";
    var who = document.createElement("span"); who.textContent = me.email; bar.appendChild(who);
    if (me.admin && !CFG.central && !/\/admin/.test(location.pathname)) {
      var a = document.createElement("a"); a.href = root + "/admin"; a.textContent = "ניהול"; bar.appendChild(a);
    }
    // מדף הניהול של כל יישוב חוזרים לדף המרכזי של איתן (archiyosh/central)
    if (me.admin && /\/admin/.test(location.pathname)) {
      var c = document.createElement("a"); c.href = CFG.site ? "/" : "https://archiyosh.vercel.app/"; c.textContent = "לניהול הכללי"; bar.appendChild(c);
    }
    var out = document.createElement("button"); out.type = "button"; out.textContent = "יציאה"; out.onclick = A.signOut; bar.appendChild(out);
    var main = document.querySelector("main") || document.body;
    main.insertBefore(bar, main.firstChild);
  }

  function here() { return location.origin + location.pathname; }
})();
