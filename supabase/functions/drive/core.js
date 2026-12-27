// המחסן בדרייב: הקבצים נשמרים בדרייב של איתן, והאתר הוא היחיד שמציג אותם.
// העלאה הולכת ישר מהטלפון לדרייב (קישור חד-פעמי). צפייה עוברת דרך כאן, רק עם קישור חתום וזמני.
// הקבצים בדרייב נשארים פרטיים. ההרשאה היא drive.file: רק קבצים שהאתר עצמו יצר.
const G_TOKEN = "https://oauth2.googleapis.com/token";
const G_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const G_API = "https://www.googleapis.com/drive/v3";
const G_UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const PATH = /^inbox\/[\w-]{1,80}\/[\w-]{1,40}\.[a-z0-9]{1,5}$/i;
// קובץ של יישוב: inbox/<יישוב>__.... בלי זה, הקובץ של מצפה שי. אותו כלל כמו site_of במסד הנתונים
const siteOf = (p) => (/^inbox\/([a-z][a-z0-9-]{1,30})__/.exec(p) || [])[1] || null;
const SLUG = /^[a-z][a-z0-9-]{1,30}$/;
const MAX_FILE = 300 * 1024 * 1024;
const KEEP_FREE = 1024 ** 3; // תמיד משאירים 1GB פנוי, כי Gmail חולק את אותו מקום
const CHUNK = 8 * 1024 * 1024; // סרטון נשלח בחתיכות, כי לפונקציה יש מגבלת זמן
const HOUR3 = 3 * 3600;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, range",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Expose-Headers": "content-range, content-length, accept-ranges",
};

class Fail extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const now = () => Math.floor(Date.now() / 1000);
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// env: { url, secretKey, publicKey, clientId, clientSecret, siteUrl }
export function makeHandler(env, fetch = globalThis.fetch) {
  const self = env.url + "/functions/v1/drive";
  let conn = null, connAt = 0, access = null;

  async function db(path, opts = {}) {
    const r = await fetch(env.url + "/rest/v1/" + path, {
      method: opts.method || "GET",
      headers: { apikey: env.secretKey, "Content-Type": "application/json", Prefer: opts.prefer || "return=representation" },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (!r.ok) { console.error("db", path.split("?")[0], r.status, await r.text()); throw new Fail(500, "db"); }
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }

  // קריאה בשם מי שמחובר, כדי שההרשאות של מסד הנתונים יחולו עליו
  async function asUser(req, fn, args) {
    const auth = req.headers.get("authorization") || "";
    if (!/^Bearer .+\..+\..+/.test(auth)) throw new Fail(401, "login");
    const r = await fetch(env.url + "/rest/v1/rpc/" + fn, {
      method: "POST", headers: { apikey: env.publicKey, Authorization: auth, "Content-Type": "application/json" },
      body: JSON.stringify(args || {}),
    });
    if (!r.ok) throw new Fail(r.status === 401 ? 401 : 403, "login");
    return r.json();
  }
  async function member(req, site) {
    const me = await (site ? asUser(req, "site_whoami", { p_site: site }) : asUser(req, "whoami"));
    if (!me || !me.member) throw new Fail(403, "not_member");
    return me;
  }
  async function admin(req) {
    const me = await member(req);
    if (!me.admin) throw new Fail(403, "not_admin");
    return me;
  }

  async function connection(fresh) {
    if (!conn || fresh || now() - connAt > 60) { conn = (await db("archive_drive_conn?id=eq.1"))[0]; connAt = now(); }
    if (!conn) throw new Fail(500, "setup");
    return conn;
  }

  async function token() {
    const c = await connection();
    if (!c.refresh_token) throw new Fail(503, "not_connected");
    if (access && access.from === c.refresh_token && access.exp > now() + 60) return access.value;
    const r = await fetch(G_TOKEN, { method: "POST", body: new URLSearchParams({
      client_id: env.clientId, client_secret: env.clientSecret, refresh_token: c.refresh_token, grant_type: "refresh_token",
    }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) { console.error("google token", r.status, j.error); throw new Fail(503, j.error === "invalid_grant" ? "reconnect" : "google"); }
    access = { from: c.refresh_token, value: j.access_token, exp: now() + (j.expires_in || 3600) };
    return access.value;
  }

  async function google(url, opts = {}) {
    const go = async () => fetch(url, { ...opts, headers: { Authorization: "Bearer " + await token(), ...(opts.headers || {}) } });
    let r = await go();
    if (r.status === 401) { access = null; conn = null; r = await go(); } // החיבור בוטל או התחלף: מבקשים אישור חדש פעם אחת
    if (!r.ok && !(opts.allow || []).includes(r.status)) {
      console.error("google", new URL(url).pathname, r.status, (await r.text()).slice(0, 500));
      throw new Fail(502, "google");
    }
    return r;
  }

  async function freeBytes() {
    const q = (await (await google(G_API + "/about?fields=storageQuota")).json()).storageQuota || {};
    return { used: +q.usage || 0, limit: q.limit ? +q.limit : null, free: q.limit ? +q.limit - (+q.usage || 0) : Infinity };
  }

  // ---------- חתימות ----------
  async function hmac(text) {
    const c = await connection();
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(c.sign_key), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    return { key, data: new TextEncoder().encode(text) };
  }
  async function seal(kind, obj) {
    const body = b64(new TextEncoder().encode(JSON.stringify(obj)));
    const { key, data } = await hmac(kind + "." + body);
    return body + "." + b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, data)));
  }
  async function unseal(kind, tok) {
    try {
      const [body, sig] = String(tok).split(".");
      const { key, data } = await hmac(kind + "." + body);
      if (!await crypto.subtle.verify("HMAC", key, unb64(sig), data)) throw 0;
      const obj = JSON.parse(new TextDecoder().decode(unb64(body)));
      if (obj.e < now()) throw 0;
      return obj;
    } catch (e) { if (e instanceof Fail) throw e; throw new Fail(403, "bad_link"); }
  }

  // ---------- חיבור החשבון (רק איתן) ----------
  async function connect(req) {
    await admin(req);
    if (!env.clientId || !env.clientSecret) throw new Fail(503, "no_client");
    // חוזרים לאתר שממנו באו: הרגיל, או גרסת בדיקה שלו
    const from = req.headers.get("origin") || "";
    const state = await seal("state", { e: now() + 600, b: /^https:\/\/mitzpe-shai-archive-[a-z0-9-]+-eytan5\.vercel\.app$/.test(from) ? from : env.siteUrl });
    return { url: G_AUTH + "?" + new URLSearchParams({
      client_id: env.clientId, redirect_uri: self + "/callback", response_type: "code", scope: SCOPE,
      access_type: "offline", prompt: "consent select_account", state,
    }) };
  }

  async function callback(url) {
    let site = env.siteUrl;
    const back = (r) => new Response(null, { status: 302, headers: { Location: site + "/admin?drive=" + r } });
    try {
      site = (await unseal("state", url.searchParams.get("state"))).b;
      const code = url.searchParams.get("code");
      if (!code) return back("cancelled");
      const r = await fetch(G_TOKEN, { method: "POST", body: new URLSearchParams({
        client_id: env.clientId, client_secret: env.clientSecret, code, grant_type: "authorization_code", redirect_uri: self + "/callback",
      }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.refresh_token) { console.error("google code", r.status, j.error); return back("failed"); }
      if (!String(j.scope || "").split(" ").includes(SCOPE)) return back("no_permission");
      const c = await connection(true);
      const h = { Authorization: "Bearer " + j.access_token };
      // אם זה אותו חשבון, ממשיכים עם אותה תיקייה. חשבון אחר לא יכול להחליף מחסן שכבר יש בו קבצים.
      let folder = null;
      if (c.folder_id) {
        const f = await fetch(G_API + "/files/" + c.folder_id + "?fields=id,trashed", { headers: h });
        if (f.ok && !(await f.json()).trashed) folder = c.folder_id;
        else if ((await db("archive_drive_files?select=path&ready=eq.true&limit=1")).length) return back("other_account");
      }
      if (!folder) {
        folder = await newFolder(j.access_token, "ארכיון מצפה שי");
        await db("sites?drive_folder_id=not.is.null", { method: "PATCH", prefer: "return=minimal", body: { drive_folder_id: null } }); // תיקיות של חשבון קודם
      }
      await db("archive_drive_conn?id=eq.1", { method: "PATCH", prefer: "return=minimal",
        body: { refresh_token: j.refresh_token, folder_id: folder, connected_at: new Date().toISOString() } });
      conn = null; access = null;
      return back("ok");
    } catch (e) { console.error("callback", e && e.code || e); return back("failed"); }
  }

  async function status(req, site) {
    if (site && !SLUG.test(site)) throw new Fail(400, "bad_request");
    const me = await member(req, site);
    let out;
    try {
      const q = await freeBytes();
      out = { connected: q.free > KEEP_FREE, reason: q.free > KEEP_FREE ? null : "full", maxFileMB: MAX_FILE / 1048576 };
      if (me.admin) Object.assign(out, { used: q.used, limit: q.limit });
    } catch (e) { if (!(e instanceof Fail)) throw e; out = { connected: false, reason: e.code }; }
    if (me.admin) {
      out.waiting = (await db("rpc/archive_not_in_drive", { method: "POST", body: {} })).length;
      out.files = (await db("archive_drive_files?select=path&ready=eq.true")).length;
    }
    return out;
  }

  // ---------- העלאה ----------
  async function newFolder(auth, name) {
    const f = await fetch(G_API + "/files?fields=id", { method: "POST", headers: { Authorization: "Bearer " + auth, "Content-Type": "application/json" },
      body: JSON.stringify({ name: name + " (מחסן האתר)", mimeType: "application/vnd.google-apps.folder",
        description: "הקבצים של אתר הארכיון. לא למחוק ולא להעביר מכאן." }) });
    if (!f.ok) { console.error("google folder", f.status, (await f.text()).slice(0, 500)); throw new Fail(502, "google"); }
    return (await f.json()).id;
  }
  // לכל יישוב תיקייה משלו בדרייב. נוצרת בהעלאה הראשונה
  async function folderFor(site) {
    if (!site) return (await connection()).folder_id;
    const row = (await db("sites?select=name,drive_folder_id&slug=eq." + site))[0];
    if (!row) throw new Fail(404, "unknown");
    if (row.drive_folder_id) return row.drive_folder_id;
    const id = await newFolder(await token(), row.name);
    await db("sites?slug=eq." + site, { method: "PATCH", prefer: "return=minimal", body: { drive_folder_id: id } });
    return id;
  }
  async function openSession(path, size, type, origin) {
    const id = (await (await google(G_API + "/files/generateIds?count=1&space=drive")).json()).ids[0];
    const headers = { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": type, "X-Upload-Content-Length": String(size) };
    if (origin) headers.Origin = origin; // בלי זה דרייב לא מרשה לדפדפן להעלות
    const parent = await folderFor(siteOf(path));
    const r = await google(G_UPLOAD, { method: "POST", headers,
      body: JSON.stringify({ id, name: path.slice(6).replace("/", " "), parents: [parent], mimeType: type }) });
    return { id, url: r.headers.get("location") };
  }

  async function start(req) {
    const { path, size, type } = await req.json();
    if (!PATH.test(path || "") || !Number.isInteger(size) || size < 1) throw new Fail(400, "bad_request");
    const site = siteOf(path), me = await member(req, site);
    if (size > MAX_FILE) throw new Fail(413, "too_big");
    const mime = /^[\w.+-]+\/[\w.+-]+$/.test(String(type || "").split(";")[0]) ? String(type).split(";")[0] : "application/octet-stream";
    const p = encodeURIComponent(path);
    const old = (await db("archive_drive_files?path=eq." + p))[0];
    if (old && old.uploaded_by !== me.email) throw new Fail(409, "taken");
    if (old && old.ready) return { done: true };
    // נתיב שכבר מופיע בארכיון שייך לקובץ קיים, ואי אפשר להחליף אותו
    if ((await db((site ? "site_items" : "archive_items") + "?select=id&limit=1&or=(path.eq." + p + ",voice.eq." + p + ")")).length) throw new Fail(409, "taken");
    if ((await freeBytes()).free - size < KEEP_FREE) throw new Fail(507, "full");
    const s = await openSession(path, size, mime, req.headers.get("origin"));
    await db("archive_drive_files?on_conflict=path", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { path, drive_id: s.id, size, type: mime, uploaded_by: me.email, ready: false } });
    return { url: s.url };
  }

  // לא סומכים על הדפדפן: שואלים את דרייב אם הקובץ באמת הגיע ובגודל הנכון
  async function confirm(path, id, size) {
    const r = await google(G_API + "/files/" + id + "?fields=size,trashed", { allow: [404] });
    if (r.status === 404) throw new Fail(409, "not_uploaded");
    const f = await r.json();
    if (f.trashed || +f.size !== +size) throw new Fail(409, "not_uploaded");
    await db("archive_drive_files?path=eq." + encodeURIComponent(path), { method: "PATCH", prefer: "return=minimal", body: { ready: true } });
  }
  async function finish(req) {
    const { path } = await req.json();
    if (!PATH.test(path || "")) throw new Fail(400, "bad_request");
    const me = await member(req, siteOf(path));
    const row = (await db("archive_drive_files?path=eq." + encodeURIComponent(path)))[0];
    if (!row || row.uploaded_by !== me.email) throw new Fail(404, "unknown");
    if (!row.ready) await confirm(path, row.drive_id, row.size);
    return { ok: true };
  }

  // מעתיק קובץ אחד מהמחסן הישן. המקור נשאר במקומו.
  async function migrate(req) {
    const me = await admin(req);
    const list = await db("rpc/archive_not_in_drive", { method: "POST", body: {} });
    if (!list.length) return { left: 0 };
    const o = list[0], size = +o.size;
    if ((await freeBytes()).free - size < KEEP_FREE) throw new Fail(507, "full");
    const src = await fetch(env.url + "/storage/v1/object/" + (siteOf(o.path) ? "sites" : "archive") + "/" + o.path.split("/").map(encodeURIComponent).join("/"), { headers: { apikey: env.secretKey } });
    if (!src.ok) { console.error("migrate read", src.status); throw new Fail(502, "source"); }
    const s = await openSession(o.path, size, o.type, null);
    await db("archive_drive_files?on_conflict=path", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { path: o.path, drive_id: s.id, size, type: o.type, uploaded_by: me.email, ready: false } });
    const up = await fetch(s.url, { method: "PUT", headers: { "Content-Length": String(size), "Content-Type": o.type }, body: src.body, duplex: "half" });
    if (!up.ok) { console.error("migrate write", up.status); throw new Fail(502, "google"); }
    await confirm(o.path, s.id, size);
    return { left: list.length - 1 };
  }

  // ---------- צפייה ----------
  async function sign(req) {
    const { paths } = await req.json();
    if (!Array.isArray(paths) || paths.length > 5000) throw new Fail(400, "bad_request");
    const visible = new Set(await asUser(req, "archive_visible_paths", { paths }));
    const rows = await db("rpc/archive_drive_lookup", { method: "POST", body: { paths: paths.filter((p) => visible.has(p)) } });
    const e = (Math.floor(now() / HOUR3) + 2) * HOUR3; // אותו קישור לכמה שעות, כדי שהדפדפן לא יוריד שוב
    const urls = {};
    for (const r of rows) urls[r.path] = self + "/file/" + await seal("file", { i: r.drive_id, t: r.type, s: +r.size, e });
    return { urls };
  }

  async function file(req, tok) {
    const f = await unseal("file", tok);
    const h = { ...CORS, "Content-Type": f.t, "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=" + Math.max(0, f.e - now()),
      "Content-Disposition": /^(image\/(?!svg)|video\/|audio\/|application\/(pdf|json)$)/.test(f.t) ? "inline" : "attachment" };
    let from = 0, to = f.s - 1, part = false;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
    if (m && (m[1] || m[2])) {
      part = true;
      if (m[1]) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); } else from = Math.max(0, f.s - +m[2]);
      if (from > to) return new Response(null, { status: 416, headers: { ...h, "Content-Range": "bytes */" + f.s } });
      to = Math.min(to, from + CHUNK - 1);
      h["Content-Range"] = `bytes ${from}-${to}/${f.s}`;
    }
    h["Content-Length"] = String(to - from + 1);
    if (req.method === "HEAD") return new Response(null, { status: part ? 206 : 200, headers: h });
    const r = await google(G_API + "/files/" + f.i + "?alt=media", { headers: part ? { Range: `bytes=${from}-${to}` } : {} });
    return new Response(r.body, { status: part ? 206 : 200, headers: h });
  }

  const posts = { connect, start, finish, migrate, sign };
  return async function handle(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Max-Age": "86400" } });
    const url = new URL(req.url);
    const [action, arg] = url.pathname.replace(/^.*?\/drive\/?/, "").split("/");
    try {
      if (req.method === "GET" && action === "callback") return await callback(url);
      if ((req.method === "GET" || req.method === "HEAD") && action === "file") return await file(req, arg);
      let out;
      if (req.method === "GET" && action === "status") out = await status(req, url.searchParams.get("site"));
      else if (req.method === "POST" && Object.hasOwn(posts, action)) out = await posts[action](req);
      else throw new Fail(404, "not_found");
      return Response.json(out, { headers: { ...CORS, "Cache-Control": "no-store" } });
    } catch (e) {
      if (!(e instanceof Fail)) console.error(e);
      return Response.json({ error: e instanceof Fail ? e.code : "internal" }, { status: e instanceof Fail ? e.status : 500, headers: { ...CORS, "Cache-Control": "no-store" } });
    }
  };
}
