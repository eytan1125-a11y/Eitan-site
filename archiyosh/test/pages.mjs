// עובר על הדפים בדפדפן אמיתי, מול Supabase מדומה: דף מרכזי, יישוב חדש, הוספת אדם, העלאה, צפייה.
// להריץ: sh archiyosh/build.sh && node archiyosh/test/pages.mjs [תיקייה לצילומי מסך]
import assert from 'node:assert'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const PORT = 8791, B = 'http://localhost:' + PORT, OUT = new URL('../.vercel/output/', import.meta.url).pathname, SHOTS = process.argv[2];
process.env.SUPABASE_URL = B; const page_ = require(OUT + 'functions/page.func/index.cjs'), routes = JSON.parse(fs.readFileSync(OUT + 'config.json')).routes;
const jwt = (e) => 'h.' + Buffer.from(JSON.stringify({ email: e, exp: 9999999999 })).toString('base64url') + '.s';
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.jpg': 'image/jpeg' };
const S = { sites: [{ slug: 'mitzpe-shai', name: 'ארכיון מצפה שי', url: 'https://mitzpe.example', hero: null }, { slug: 'nisayon', name: 'נסיון', url: 'https://nisayon.example', hero: null }], members: [], items: [], removals: [], prints: [], reports: [], parts: [], sizes: [], why: [], files: new Map() };
const siteOf = (p) => /^inbox\/([a-z][a-z0-9-]{1,30})__/.exec(p)?.[1];
function api(u, m, body, h) {
  const e = (() => { try { return JSON.parse(Buffer.from(h.authorization.split('.')[1], 'base64url')).email; } catch { return null; } })(), boss = e === 'boss@x.co';
  const isIn = (s) => boss || S.members.some((x) => x.site === s && x.email === e), q = u.searchParams, eq = (k) => q.get(k)?.replace(/^eq\./, '');
  const p = u.pathname; let k;
  if (p === '/rest/v1/rpc/site_public') { const s = S.sites.find((x) => x.slug === body.p_site); return [200, s || null]; }
  if (p.startsWith('/auth/v1/settings')) return [200, { external: { google: true } }];
  if (p.startsWith('/functions/v1/drive')) {
    if (p.endsWith('status')) return [200, S.drive ? { connected: true, maxFileMB: 100 } : { connected: false }];
    if (p.endsWith('start')) return [200, { url: S.drive }];
    if (p.endsWith('finish')) { S.why.push(q.get('why')); return S.ok ? [200, { ok: true }] : [409, { error: 'not_uploaded' }]; }
    return [200, { urls: {} }];
  }
  if (p.startsWith('/storage/v1/object/public/')) return [200, S.files.get(p.slice(26))];
  if (p.startsWith('/storage/v1/object/s/')) return [200, S.files.get(p.slice(21))];
  if (!e) return [401, {}];
  if (p === '/rest/v1/rpc/whoami') return [200, { email: e, member: boss, admin: boss }];
  if (p === '/rest/v1/rpc/site_whoami') return [200, { email: e, member: isIn(body.p_site), admin: boss }];
  if (p === '/rest/v1/rpc/sites_overview') return boss ? [200, S.sites.map((s) => { const i = S.items.filter((x) => siteOf(x.path) === s.slug); return { ...s, items: i.length, last: i.length ? new Date().toISOString() : null, waiting: S.removals.filter((x) => siteOf(x.path) === s.slug).length, people: S.members.filter((x) => x.site === s.slug).length }; })] : [400, {}];
  if (p === '/rest/v1/rpc/site_add_members') { S.members.push({ site: body.p_site, email: body.pasted.trim() }); return [200, { found: 1, added: 1 }]; }
  if (p === '/rest/v1/rpc/site_search') { assert.ok(isIn(body.p_site)); return [200, S.items.filter((x) => siteOf(x.path) === body.p_site && x.note?.includes(body.q)).map((x) => x.path)]; }
  if (p === '/rest/v1/sites' && m === 'POST') { S.sites.push({ url: null, ...body }); return [201]; }
  if (p === '/rest/v1/sites') { assert.ok(boss); const s = S.sites.find((x) => x.slug === eq('slug')); if (m === 'PATCH') { assert.deepEqual(Object.keys(body), ['hero']); Object.assign(s, body); } return [200, [{ hero: s.hero }]]; }
  if (p === '/rest/v1/photo_prints') {
    assert.ok(boss); const row = S.prints.find((x) => x.path === eq('path'));
    if (m === 'POST') { assert.match(body.print, /^[0-9a-f]{64}$/); S.prints.push({ differs_from: [], ...body }); return [201]; }
    if (m === 'PATCH') { Object.assign(row, body); return [204]; }
    return [200, S.prints];
  }
  if (p === '/rest/v1/site_items' && m === 'PATCH') { assert.ok(boss); S.items[eq('id') - 1].status = body.status; return [204]; }
  if (p === '/rest/v1/site_items') { if (m === 'POST') { for (const r of [].concat(body)) { assert.ok(isIn(siteOf(r.path)), r.path); S.items.push({ id: S.items.length + 1, status: 'approved', ...r }); } return [201]; } assert.ok(eq('site'), 'filter by site'); return [200, S.items.filter((x) => siteOf(x.path) === eq('site') && x.status === eq('status') && (!eq('type') || x.type === eq('type')))]; }
  if (p === '/rest/v1/site_removals') { if (m === 'POST') { S.removals.push({ id: 1, created_at: new Date().toISOString(), ...body }); return [201]; } assert.ok(eq('site')); return [200, S.removals.filter((x) => siteOf(x.path) === eq('site'))]; }
  if (p === '/rest/v1/site_members') { assert.ok(eq('site')); if (m === 'DELETE') { S.members = S.members.filter((x) => !(x.site === eq('site') && x.email === eq('email'))); return [204]; } return [200, S.members.filter((x) => x.site === eq('site'))]; }
  if (p === '/rest/v1/problem_reports') { assert.ok(isIn(body.site)); S.reports.push(body); return [201]; }
  if (S.block && p.startsWith('/storage/v1/object/sites/')) return [500, {}];
  if (p === '/storage/v1/object/sign/sites') return [200, body.paths.map((x) => ({ path: x, signedURL: S.files.has('sites/' + x) ? '/object/s/sites/' + x : null }))];
  if ((k = /^\/storage\/v1\/object\/((sites|site-heroes)\/.+)/.exec(p)) && m === 'POST') { assert.ok(k[2] === 'sites' ? isIn(siteOf(k[1].slice(6))) : boss); S.files.set(k[1], body); return [200, {}]; }
  throw new Error('unexpected ' + m + ' ' + u);
}
const errors = [];
http.createServer(async (q, r) => {
  const ch = []; for await (const c of q) ch.push(c); const raw = Buffer.concat(ch), u = new URL(q.url, B);
  if (u.pathname === '/up-small') { S.sizes.push(raw.length); if (raw.length > 750e3) { S.ok = false; return q.socket.destroy(); } S.ok = true; S.last = raw; r.writeHead(200); return r.end(); }
  if (u.pathname === '/up-parts') { const c = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(q.headers['content-range'] || ''); if (!c) return q.socket.destroy(); S.parts.push(raw); const end = +c[2] + 1 === +c[3]; S.ok = end; r.writeHead(end ? 200 : 308); return r.end(); }
  if (u.pathname === '/up') { r.writeHead(200); return r.end(); }
  if (/^\/(rest|auth|storage|functions)\//.test(u.pathname)) {
    try { const [code, out] = api(u, q.method, /json/.test(q.headers['content-type'] || '') && raw.length && !u.pathname.startsWith('/storage/v1/object/sites') ? JSON.parse(raw) : raw, q.headers);
      r.writeHead(code, { 'content-type': Buffer.isBuffer(out) ? 'image/jpeg' : 'application/json' }); return r.end(Buffer.isBuffer(out) ? out : out === undefined ? '' : JSON.stringify(out)); }
    catch (e) { errors.push(e.message); r.writeHead(500); return r.end(); }
  }
  // הניתוב לפי config.json, כמו ב-Vercel
  const stat = (p) => { const f = path.join(OUT, 'static', p.endsWith('/') ? p + 'index.html' : p); return fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
  const file = (f, code = 200) => { let d = fs.readFileSync(f); if (f.endsWith('central-config.js')) d = String(d).replace(/https:\/\/wz[^"]+/, B); r.writeHead(code, { 'content-type': MIME[path.extname(f)] }); r.end(d); };
  if (stat(u.pathname)) return file(stat(u.pathname));
  for (const t of routes.filter((t) => t.src && !t.continue)) {
    const m = new RegExp(t.src).exec(u.pathname); if (!m) continue; const fill = (s) => s.replace(/\$(\d)/g, (_, n) => m[n] || '');
    if (t.headers) { r.writeHead(t.status, { location: fill(t.headers.Location) }); return r.end(); }
    if (t.dest.startsWith('/page')) { q.url = fill(t.dest); return page_(q, r); }
    if (stat(fill(t.dest))) return file(stat(fill(t.dest)), t.status);
  }
  r.writeHead(404); r.end();
}).listen(PORT);

const browser = await chromium.launch();
async function as(email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route(/fonts\.g|\.example/, (x) => x.abort());
  if (email) await ctx.addInitScript(([t, e]) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify({ access_token: t, refresh_token: 'r', token_type: 'bearer', expires_in: 9e8, expires_at: 9999999999, user: { id: '1', email: e, user_metadata: { full_name: 'בדיקה' } } })), [jwt(email), email]);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p;
}
const shot = async (p, n) => { if (SHOTS) { await p.waitForTimeout(300); await p.screenshot({ path: path.join(SHOTS, n + '.png'), fullPage: true }); } };
const img = path.resolve(new URL('../../nisayon/gazelle.jpg', import.meta.url).pathname);

// איתן: דף מרכזי ופתיחת יישוב
let p = await as('boss@x.co'); await p.goto(B + '/'); await p.waitForSelector('.project'); assert.equal(await p.locator('.project').count(), 2);
assert.equal(await p.locator('.userbar a').count(), 0);
await p.click('#new-open'); await p.click('#n-save'); assert.match(await p.textContent('#n-err') || 'x', /./);
await p.fill('#n-name', 'ארכיון גבעת <b>הראל</b>'); await p.fill('#n-slug', 'Givat Harel'); assert.equal(await p.inputValue('#n-slug'), 'givat-harel'); await p.setInputFiles('#n-hero', img); await shot(p, 'new');
await p.click('#n-save'); await p.waitForFunction(() => document.querySelectorAll('.project').length === 3);
assert.match(S.sites[2].hero, /^givat-harel-\d+\.jpg$/); S.sites[2].name = 'ארכיון גבעת הראל'; S.sites.push({ slug: 'other', name: 'ארכיון אחר', url: null, hero: null });
await p.locator('.project').nth(2).getByText('העתקת קישור').click(); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), B + '/givat-harel/');
// דף הניהול של היישוב
await p.locator('.project').nth(2).getByText('ניהול', { exact: true }).click(); await p.waitForURL('**/givat-harel/admin'); await p.fill('#paste', 'ana@x.co'); await p.click('#add'); await p.waitForSelector('.member'); assert.equal(await p.locator('#drive-card').isVisible(), false);
assert.equal(await p.title(), 'ניהול · ארכיון גבעת הראל'); await shot(p, 'admin'); await p.click('text=לניהול הכללי'); await p.waitForURL(B + '/'); await p.waitForSelector('.project'); await p.goBack(); await p.waitForSelector('.userbar');
await p.click('text=לצפייה בארכיון'); await p.waitForURL('**/givat-harel/archive/'); assert.equal(await p.getByText('לניהול הכללי').count(), 0);

// מי שקיבל קישור: רואה רק את היישוב שלו
let a = await as('ana@x.co'); await a.goto(B + '/givat-harel'); await a.waitForSelector('.userbar'); assert.equal(a.url(), B + '/givat-harel/');
const source = await (await fetch(B + '/givat-harel/')).text(); assert.match(source, /og:title" content="ארכיון גבעת הראל"/); assert.match(source, /og:image" content="[^"]+site-heroes\/givat-harel/); assert.doesNotMatch(source + await (await fetch(B + '/givat-harel/archive/')).text() + await (await fetch(B + '/givat-harel/privacy.html')).text() + await (await fetch(B + '/givat-harel/config.js')).text(), /מצפה שי/);
await shot(a, 'site'); await a.setInputFiles('#file-input', img); await a.waitForSelector('#consent-btn'); await a.selectOption('#dates select[aria-label="שנה"]', '2024'); await a.fill('#note', 'חריש ראשון'); await a.click('#consent-btn'); await a.click('#send'); await a.waitForSelector('#screen-done:not([hidden])'); assert.equal(await a.evaluate(() => document.activeElement.id), 'done-title');
assert.match(S.items[0].path, /^inbox\/givat-harel__[\w-]+\/001\.jpg$/); assert.match(S.items[0].folder, /^inbox\/givat-harel__/);
await a.click('#screen-done a[href="archive/"]'); await a.waitForSelector('.cell'); assert.equal(a.url(), B + '/givat-harel/archive/'); assert.ok(await a.locator('.cell img').evaluate((i) => i.decode().then(() => i.naturalWidth > 0)));
await a.fill('#q', 'חריש'); await a.waitForSelector('#q-info:not([hidden])'); assert.match(await a.textContent('#say'), /נמצאו 1/); assert.match(await a.getAttribute('.cell', 'aria-label'), /^תמונה, .*2024, חריש ראשון$/); assert.equal(await a.locator('h2.year').count(), 1);
// מקלדת: הפתיחה עוברת לתמונה, הדף שמאחור נעול, והסגירה חוזרת לאותה תמונה
await a.focus('.cell'); await a.keyboard.press('Enter'); const at = () => a.evaluate(() => document.activeElement.id || document.activeElement.className); assert.equal(await at(), 'close');
for (let i = 0; i < 6; i++) { await a.keyboard.press('Tab'); assert.ok(await a.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('#viewer'))); } await shot(a, 'viewer'); await a.keyboard.press('Escape'); assert.equal(await at(), 'cell');
await a.click('.cell'); assert.equal(await a.locator('#bg-open').isVisible(), false); await a.click('#rm-open'); await a.click('#rm-send'); await a.waitForSelector('#rm-done:not([hidden])'); assert.equal(S.removals.length, 1);
for (const u of ['/other/', '/other/archive/', '/']) { await a.goto(B + u); await a.waitForSelector('#gate'); assert.match(await a.textContent('#gate'), /לא ברשימה/); }
await a.goto(B + '/givat-harel/admin'); await a.waitForSelector('#not-admin:not([hidden])'); assert.equal(await a.getByText('לניהול הכללי').count(), 0);

// תמונות כפולות: אותה תמונה מוקטנת נתפסת, תמונה אחרת לא. איתן מוריד, מחזיר, או משאיר את שתיהן
const small = Buffer.from(await p.evaluate(async (u) => { const b = await createImageBitmap(await (await fetch(u)).blob()), c = document.createElement('canvas'); c.width = 400; c.height = Math.round(400 * b.height / b.width); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.5).split(',')[1]; }, 'data:image/jpeg;base64,' + fs.readFileSync(img).toString('base64')), 'base64');
const add = (n, buf, more) => { const f = 'inbox/givat-harel__' + n; S.files.set('sites/' + f + '/001.jpg', buf); S.items.push({ id: S.items.length + 1, status: 'approved', type: 'image', path: f + '/001.jpg', folder: f, ...more }); };
add('small', small, { name: 'דנה', date: '2024-05-03' }); add('hill', fs.readFileSync(new URL('../../mitzpe-shai-archive/hill.jpg', import.meta.url)));
const admin = B + '/givat-harel/admin'; await p.goto(admin); await p.waitForSelector('.dupe'); assert.equal(await p.locator('.dupe').count(), 2); assert.equal(S.prints.length, 3);
assert.equal(await p.locator('.dupe').first().locator('.dupe-best').count(), 1); await p.locator('#dupes-card').scrollIntoViewIfNeeded(); await p.locator('.dupe img').last().evaluate((i) => i.decode()); if (SHOTS) await p.locator('#dupes-card').screenshot({ path: path.join(SHOTS, 'dupes.png') });
await p.locator('.dupe').nth(1).getByText('להוריד').click(); await p.waitForSelector('.dupe.down'); assert.equal(S.items[1].status, 'hidden'); assert.equal(await p.locator('.dupe').first().getByText('להוריד').isVisible(), false);
if (SHOTS) await p.locator('#dupes-card').screenshot({ path: path.join(SHOTS, 'dupes-down.png') });
await p.getByText('להחזיר').click(); await p.waitForFunction(() => !document.querySelector('.dupe.down')); assert.equal(S.items[1].status, 'approved');
await p.click('text=להשאיר את שתיהן'); await p.waitForSelector('#dupes .ok-msg'); await p.click('#dupes-again'); await p.waitForFunction(() => /לא מצאנו/.test(document.querySelector('#dupes-msg').textContent)); assert.equal(S.prints.length, 3);
S.items.length = 1;

// הטלפון לא מגיע לדרייב: אחרי שני ניסיונות הקבצים הולכים למחסן הרגיל. הקובץ נקרא בבחירה, אז לא אכפת לנו שהוא השתנה מאז
S.drive = 'http://localhost:1/up'; const tmp = path.join(fs.mkdtempSync('/tmp/up-'), 'a.jpg'); fs.copyFileSync(img, tmp);
const pickAndSend = async (f, change) => { await p.goto(B + '/givat-harel/'); await p.setInputFiles('#file-input', f); await p.waitForSelector('#consent-btn'); await p.selectOption('#dates select[aria-label="שנה"]', '2024').catch(() => {}); if (change) change(); await p.click('#consent-btn'); await p.click('#send'); };
await pickAndSend(tmp, () => fs.appendFileSync(tmp, 'x')); await p.waitForSelector('#screen-done:not([hidden])'); assert.deepEqual(S.why, ['net', 'net']); assert.equal(S.items.length, 2); assert.equal(S.files.get('sites/' + S.items[1].path).length, fs.statSync(img).size);
// דרייב עובד: בלי מחסן רגיל ובלי דיווח
S.drive = B + '/up'; S.ok = true; S.why.length = 0; await pickAndSend(img); await p.waitForSelector('#screen-done:not([hidden])'); assert.deepEqual(S.why, [null, null]); assert.equal(S.files.has('sites/' + S.items[2].path), false);
// הרשת לא מעבירה קובץ שלם: עובר בחלקים, ומגיע זהה
S.drive = B + '/up-parts'; S.ok = false; S.why.length = 0; await pickAndSend(img); await p.waitForSelector('#screen-done:not([hidden])'); assert.equal(S.why[0], 'net'); const sentAll = Buffer.concat(S.parts); assert.ok(sentAll.subarray(0, fs.statSync(img).size).equals(fs.readFileSync(img))); S.items.length = 3;
// תמונה כבדה נחתכת: האתר מקטין לבד ומנסה שוב, והתאריך נשמר
const heavy = path.join(path.dirname(tmp), 'IMG_20200228_131526.jpg'); fs.writeFileSync(heavy, Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1350; const g = c.getContext('2d'); for (let x = 0; x < 2400; x += 12) for (let y = 0; y < 1350; y += 12) { g.fillStyle = `hsl(${Math.random() * 360} 40% 50%)`; g.fillRect(x, y, 12, 12); } return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }), 'base64'));
S.drive = B + '/up-small'; S.ok = false; S.why.length = 0; await pickAndSend(heavy); await p.waitForSelector('#screen-done:not([hidden])'); const light = S.sizes.at(-2); assert.ok(S.sizes[0] > 750e3 && light <= 700 * 1024, String(S.sizes)); /* הדפדפן לפעמים חוזר לבד על חיבור שנסגר, אז לא סופרים */ assert.deepEqual(S.why, ['net', null, null]);
assert.equal(S.items.at(-1).date, '2020-02-28'); const inf = JSON.parse(S.last); assert.equal(inf.files[0].size, light); assert.equal(inf.files[0].shrunk, true); S.items.length = 3;
// שום דרך לא עובדת: דיווח תקלה שנשמר, מועתק ונשלח בוואטסאפ, ואחרי שהרשת חוזרת ממשיכים
S.drive = 'http://localhost:1/up'; S.ok = false; S.block = true; await pickAndSend(img); await p.waitForSelector('#report-saved:not([hidden])', { timeout: 30000 }); await shot(p, 'stuck');
const rep = await p.textContent('#report-text'); assert.match(rep, /ארכיון גבעת הראל/); assert.match(rep, /drive: network/); assert.match(rep, /drive-parts: network/); assert.match(rep, /regular: 500/); assert.doesNotMatch(rep, /gazelle|@/);
assert.equal(S.reports.length, 1); assert.equal(S.reports[0].report, rep); assert.equal(S.reports[0].site, 'givat-harel');
await p.click('#report-copy'); await p.waitForFunction(() => document.querySelector('#report-copy').textContent === 'הועתק'); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), rep);
const wa = new URL(await p.getAttribute('#report-wa', 'href')); assert.equal(wa.pathname, '/972527203300'); assert.equal(wa.searchParams.get('text'), rep);
S.block = false; await p.click('#retry'); await p.waitForSelector('#screen-done:not([hidden])'); S.items.length = 3;
// קובץ גדול שהטלפון כבר לא נותן לקרוא: הודעה ברורה ולא "משהו נתקע"
fs.writeFileSync(tmp, Buffer.concat([fs.readFileSync(img), Buffer.alloc(2e6)])); await pickAndSend(tmp, () => fs.appendFileSync(tmp, 'x')); await p.waitForSelector('#unreadable:not([hidden])'); await shot(p, 'unreadable'); assert.equal(S.items.length, 3);
S.drive = null; S.items.length = 1;

// תמונת רקע מהארכיון: רק איתן, עם אישור ואפשרות לחזור
const was = S.sites[2].hero; await p.goto(B + '/givat-harel/archive/'); await p.click('.cell'); await p.click('#bg-open'); await shot(p, 'bg'); await p.click('#bg-cancel'); assert.equal(S.sites[2].hero, was);
await p.click('#bg-open'); await p.click('#bg-save'); await p.waitForSelector('#bg-undo:not([hidden])'); assert.notEqual(S.sites[2].hero, was); assert.ok(S.files.has('site-heroes/' + S.sites[2].hero)); await shot(p, 'bg-done');
assert.ok((await (await fetch(B + '/givat-harel/')).text()).includes(S.sites[2].hero)); assert.ok((await p.getAttribute('[data-hero]', 'src')).endsWith(S.sites[2].hero));
await p.click('#bg-undo'); await p.waitForSelector('#bg-open:not([hidden])'); assert.equal(S.sites[2].hero, was); await p.click('#close');

// בלי כניסה, קישור שגוי, ואתר שיושב בכתובת אחרת
let n = await as(null); await n.goto(B + '/givat-harel/'); await n.waitForSelector('#g-google:not([hidden])'); await shot(n, 'gate');
const [pv] = await Promise.all([n.waitForEvent('popup'), n.click('.gate-privacy a')]); await pv.waitForLoadState(); assert.equal(new URL(pv.url()).pathname, '/givat-harel/privacy');
const pt = await pv.textContent('main'); assert.match(pt, /ארכיון גבעת הראל/); assert.match(pt, /archiyosh@gmail\.com/); assert.match(pt, /מחוץ לישראל/); await shot(pv, 'privacy'); await pv.click('text=הצהרת נגישות'); assert.match(await pv.textContent('main'), /ארכיון גבעת הראל[^]*archiyosh@gmail\.com/); await shot(pv, 'accessibility'); await pv.close();
assert.equal((await fetch(B + '/nothing/')).status, 404); assert.equal((await fetch(B + '/mitzpe-shai/archive/', { redirect: 'manual' })).headers.get('location'), 'https://mitzpe.example/archive/');
S.sites[0].hero = 'mitzpe-shai-1.jpg'; assert.match((await fetch(B + '/mitzpe-shai/hero.jpg', { redirect: 'manual' })).headers.get('location'), /site-heroes\/mitzpe-shai-1\.jpg$/);

await p.goto(B + '/'); await p.waitForSelector('.project-wait'); await shot(p, 'central'); await p.setViewportSize({ width: 1100, height: 800 }); await shot(p, 'central-wide');
assert.deepEqual(errors, []); console.log('pages ok'); process.exit(0);
