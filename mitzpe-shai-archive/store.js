// המחסן: איפה הקבצים נשמרים. אם דרייב מחובר (CFG.driveFn), קבצים חדשים נשמרים בו. אחרת במחסן של Supabase.
// שאר הדפים לא צריכים לדעת איפה כל קובץ: ArchiveStore.put שומר, ArchiveStore.sign מחזיר קישור לצפייה.
(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG || {}, AUTH = window.ArchiveAuth;
  var base = (CFG.supabaseUrl || "").replace(/\/$/, ""), fn = CFG.driveFn ? base + "/functions/v1/" + CFG.driveFn : null;
  var S = window.ArchiveStore = {};
  var st = null, SMALL = 50 * 1024 * 1024; // הגבול לקובץ ב-Supabase

  S.drive = function (action, body) {
    return AUTH.headers(body ? { "Content-Type": "application/json" } : {}).then(function (h) {
      return fetch(fn + "/" + action, { method: body ? "POST" : "GET", headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok) return j;
        throw Object.assign(new Error(j.error || r.status), { status: r.status });
      });
    });
  };
  S.hasDrive = !!fn;
  S.status = function () {
    if (!fn || !AUTH.live) return Promise.resolve({ connected: false });
    return st || (st = S.drive("status" + (CFG.site ? "?site=" + CFG.site : "")).catch(function () { st = null; return { connected: false }; }));
  };
  S.maxFileMB = function () {
    return S.status().then(function (s) { return s.connected && s.maxFileMB || CFG.maxFileMB || 50; });
  };

  S.log = []; // מה קרה בכל ניסיון שליחה, בשביל דיווח תקלה
  function note(to, size, sent, got, t) {
    S.log.push({ to: to, size: size, sent: sent, got: got, ms: Date.now() - t });
    if (S.log.length > 12) S.log.shift();
  }

  // קבצים קטנים נשלחים כבייטים מהזיכרון ולא כ-Blob: בטלפון של איתן (31.12.2026) כל שליחה של Blob נפלה מיד, גם לדרייב וגם ל-Supabase
  var RAW = 5 * 1024 * 1024;
  function raw(body) {
    if (body.rawBytes) return Promise.resolve(body.rawBytes);
    var t = Date.now();
    return new Response(body).arrayBuffer().then(function (b) { return new Uint8Array(b); }, function () { note("read", body.size, 0, "failed", t); throw new Error("read"); });
  }

  function send(to, method, url, headers, body, onProgress) {
    var size = body.size, t = Date.now(), sent = 0;
    return (size <= RAW ? raw(body) : Promise.resolve(body)).then(function (data) {
      return xhr(method, url, headers, data, function (n) { sent = n; if (onProgress) onProgress(n); });
    }).then(function (x) { note(to, size, sent, x.status, t); return x.status; }, function (e) { if (e.message !== "read") note(to, size, sent, e.message, t); throw e; });
  }

  function xhr(method, url, headers, body, onProgress) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open(method, url);
      Object.keys(headers).forEach(function (k) { x.setRequestHeader(k, headers[k]); });
      x.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded); };
      x.onload = function () { res(x); };
      x.onerror = function () { rej(new Error("network")); };
      x.send(body);
    });
  }

  // לדרייב בחלקים קטנים, לרשת שלא מעבירה קובץ שלם בבת אחת. 308 = החלק התקבל, אפשר להמשיך
  function sendParts(url, type, body, onProgress) {
    var size = body.size, step = size <= RAW ? 256 * 1024 : 4 * 1024 * 1024, t = Date.now(), at = 0;
    function next() {
      var end = Math.min(size, at + step), part = body.rawBytes ? Promise.resolve(body.rawBytes.subarray(at, end)) : raw(body.slice(at, end));
      return part.then(function (data) {
        return xhr("PUT", url, { "Content-Type": type, "Content-Range": "bytes " + at + "-" + (end - 1) + "/" + size }, data, function (n) { if (onProgress) onProgress(at + n); });
      }).then(function (x) {
        if (x.status !== 308 || end >= size) return x.status;
        at = end;
        return next();
      });
    }
    return next().then(function (code) { note("drive-parts", size, at, code, t); return code; }, function (e) { note("drive-parts", size, at, e.message, t); throw e; });
  }

  function putSupabase(path, body, type, onProgress) {
    return AUTH.headers({ "Content-Type": type, "x-upsert": "false" }).then(function (h) {
      return send("regular", "POST", base + "/storage/v1/object/" + CFG.bucket + "/" + path, h, body, onProgress);
    }).then(function (code) {
      // 409 = כבר קיים (נשלח בניסיון קודם), וזה בסדר
      if (!(code >= 200 && code < 300 || code === 409)) throw new Error(code);
    });
  }

  function putDrive(path, body, type, onProgress, parts) {
    return S.drive("start", { path: path, size: body.size, type: type }).then(function (s) {
      if (s.done) return;
      // הקובץ עצמו הולך ישר לדרייב. גם אם התשובה הלכה לאיבוד בדרך, finish בודק מול דרייב אם הוא הגיע
      // why נרשם ביומן של הפונקציה, כדי שנדע למה קובץ לא הגיע
      return (parts ? sendParts(s.url, type, body, onProgress) : send("drive", "PUT", s.url, { "Content-Type": type }, body, onProgress)).catch(function (e) { return e.message === "read" ? "read" : "net"; })
        .then(function (why) { return S.drive("finish" + (why === 200 || why === 201 ? "" : "?why=" + why), { path: path }); });
    });
  }

  var missed = {}, direct = true; // missed לפי נתיב וגודל, כי תמונה שהוקטנה מתחילה מחדש. // הטלפון לא מצליח להגיע לדרייב: עוברים למחסן הרגיל
  S.put = function (path, body, type, onProgress) {
    var id = path + ":" + body.size;
    return S.status().then(function (s) {
      if (!s.connected || !direct && body.size <= SMALL) return putSupabase(path, body, type, onProgress);
      return putDrive(path, body, type, onProgress, missed[id] > 0).catch(function (e) {
        // דרייב מלא או התנתק: שומרים במחסן הישן, ואיתן יכול להעביר אחר כך
        if (e.status === 503 || e.status === 507) return putSupabase(path, body, type, onProgress);
        // הקובץ לא הגיע לדרייב, לא שלם ולא בחלקים: שולחים דרך המחסן הרגיל
        if (e.message === "not_uploaded" && body.size <= SMALL && (missed[id] = (missed[id] || 0) + 1) > 1)
          return putSupabase(path, body, type, onProgress).then(function () { direct = false; });
        throw e;
      });
    });
  };

  // מחזיר { path: url }. קובץ שיש בדרייב מגיע משם, והשאר מהמחסן הישן.
  S.sign = function (paths, seconds) {
    if (!paths.length) return Promise.resolve({});
    var err = null;
    var ask = function () { return S.drive("sign", { paths: paths }).then(function (r) { return r.urls || {}; }); };
    var first = fn ? ask().catch(ask).catch(function (e) { err = e; return {}; }) : Promise.resolve({});
    return first.then(function (urls) {
      var rest = paths.filter(function (p) { return !urls[p]; });
      if (!rest.length) return urls;
      return AUTH.headers({ "Content-Type": "application/json" }).then(function (h) {
        return fetch(base + "/storage/v1/object/sign/" + CFG.bucket, { method: "POST", headers: h, body: JSON.stringify({ expiresIn: seconds, paths: rest }) });
      }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (list) {
        (list || []).forEach(function (s) { if (s.signedURL) urls[s.path] = base + "/storage/v1" + s.signedURL; });
        // דרייב לא ענה וחסרים קבצים: עדיף הודעת תקלה מאשר ארכיון שנראה חלקי
        if (err && rest.some(function (p) { return !urls[p]; })) throw err;
        return urls;
      });
    });
  };
})();
