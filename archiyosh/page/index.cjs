// מגיש את הדפים של יישוב אחד: אותם דפים של מצפה שי, עם השם והתמונה של היישוב.
// נעשה בשרת כדי שגם התצוגה המקדימה בוואטסאפ תראה את השם הנכון.
const fs = require("fs");
const path = require("path");

const SUPABASE = process.env.SUPABASE_URL || "https://wzfputbppvmymtsaufkk.supabase.co";
const KEY = "sb_publishable_Paj1aphSeRXl9szKDjROaw_npY1yHth"; // מפתח ציבורי, גלוי באתר ממילא
const PATHNAME = /^\/([a-z][a-z0-9-]{1,30})\/(|archive\/|admin|privacy|privacy\.html|accessibility|accessibility\.html|config\.js|hero\.jpg)$/;
const PAGES = { "": "index.html", "archive/": "archive/index.html", admin: "admin.html", privacy: "privacy.html", "privacy.html": "privacy.html", accessibility: "accessibility.html", "accessibility.html": "accessibility.html" };
const html = {};
for (const f of new Set(Object.values(PAGES))) html[f] = fs.readFileSync(path.join(__dirname, "html", f), "utf8");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function lookup(slug) {
  const r = await fetch(SUPABASE + "/rest/v1/rpc/site_public", {
    method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_site: slug }),
  });
  if (!r.ok) throw new Error("site_public " + r.status);
  return r.json();
}

function config(site) {
  return {
    siteName: site.name, heroImage: "hero.jpg", heroAlt: site.name,
    site: site.slug, root: "/" + site.slug,
    supabaseUrl: SUPABASE, supabaseAnonKey: KEY, bucket: "sites", driveFn: "drive",
    itemsTable: "site_items", removalsTable: "site_removals", membersTable: "site_members", whoamiFn: "site_whoami", searchFn: "site_search",
    loginText: "הארכיון פתוח רק לאנשים שאיתן הוסיף לרשימה. נכנסים פעם אחת, והטלפון זוכר.",
    googleOnly: true, // המייל המובנה של Supabase לא שולח לאנשים מבחוץ
    maxFileMB: 50, maxImageMB: 1.5,
    helpPhone: "972527203300", // איתן, לדיווח תקלה בוואטסאפ
  };
}

module.exports = async function (req, res) {
  const send = (code, type, body, extra) => { res.writeHead(code, { "Content-Type": type, ...extra }); res.end(body); };
  try {
    const url = new URL(req.url, "https://x");
    const m = PATHNAME.exec(url.pathname) || PATHNAME.exec("/" + url.searchParams.get("site") + "/" + (url.searchParams.get("p") || ""));
    const site = m && await lookup(m[1]);
    if (!site) return send(404, "text/html; charset=utf-8", '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>לא נמצא</title><p style="font:20px sans-serif;padding:24px">אין ארכיון בכתובת הזו. בדקו את הקישור ששלחו לכם.</p>');
    const cache = { "Cache-Control": "public, max-age=0, s-maxage=30" }; // שינוי שם או תמונה מופיע תוך חצי דקה

    const host = "https://" + (req.headers["x-forwarded-host"] || req.headers.host);
    const hero = !site.hero ? host + "/site/default.jpg" : /^https:/.test(site.hero) ? site.hero : SUPABASE + "/storage/v1/object/public/site-heroes/" + site.hero;
    if (m[2] === "hero.jpg") return send(302, "text/plain", "", { Location: hero, ...cache });
    // גם מצפה שי לוקח מכאן את תמונת הרקע, אז ההפניה לאתר שלו באה אחריה
    if (site.url) return send(302, "text/plain", "", { Location: site.url + "/" + m[2] });
    if (m[2] === "config.js") return send(200, "text/javascript; charset=utf-8", "window.ARCHIVE_CONFIG = " + JSON.stringify(config(site)) + ";", cache);

    const name = esc(site.name);
    // פונקציה ולא טקסט, כדי ש-$ בשם לא יקבל משמעות מיוחדת
    const body = html[PAGES[m[2]]]
      .replace(/https:\/\/mitzpe-shai-archive\.vercel\.app\/hill\.jpg/g, () => esc(hero))
      .replace(/ארכיון מצפה שי/g, () => name)
      .replace(/<title>ניהול הארכיון/, () => "<title>ניהול · " + name)
      .replace(/התמונות והסיפורים של הגבעה/g, "התמונות והסיפורים של היישוב");
    send(200, "text/html; charset=utf-8", body, cache);
  } catch (e) {
    console.error(e);
    send(502, "text/html; charset=utf-8", '<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>תקלה</title><p style="font:20px sans-serif;padding:24px">האתר לא נטען כרגע. נסו שוב בעוד דקה.</p>');
  }
};
