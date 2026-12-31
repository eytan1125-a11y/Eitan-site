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

  function send(method, url, headers, body, onProgress) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open(method, url);
      Object.keys(headers).forEach(function (k) { x.setRequestHeader(k, headers[k]); });
      x.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded); };
      x.onload = function () { res(x.status); };
      x.onerror = function () { rej(new Error("network")); };
      x.send(body);
    });
  }

  function putSupabase(path, body, type, onProgress) {
    return AUTH.headers({ "Content-Type": type, "x-upsert": "false" }).then(function (h) {
      return send("POST", base + "/storage/v1/object/" + CFG.bucket + "/" + path, h, body, onProgress);
    }).then(function (code) {
      // 409 = כבר קיים (נשלח בניסיון קודם), וזה בסדר
      if (!(code >= 200 && code < 300 || code === 409)) throw new Error(code);
    });
  }

  function putDrive(path, body, type, onProgress) {
    return S.drive("start", { path: path, size: body.size, type: type }).then(function (s) {
      if (s.done) return;
      // הקובץ עצמו הולך ישר לדרייב. גם אם התשובה הלכה לאיבוד בדרך, finish בודק מול דרייב אם הוא הגיע
      // why נרשם ביומן של הפונקציה, כדי שנדע למה קובץ לא הגיע
      return send("PUT", s.url, { "Content-Type": type }, body, onProgress).catch(function () { return "net"; })
        .then(function (why) { return S.drive("finish" + (why === 200 || why === 201 ? "" : "?why=" + why), { path: path }); });
    });
  }

  var missed = {}, direct = true; // הטלפון לא מצליח להגיע לדרייב: עוברים למחסן הרגיל
  S.put = function (path, body, type, onProgress) {
    return S.status().then(function (s) {
      if (!s.connected || !direct && body.size <= SMALL) return putSupabase(path, body, type, onProgress);
      return putDrive(path, body, type, onProgress).catch(function (e) {
        // דרייב מלא או התנתק: שומרים במחסן הישן, ואיתן יכול להעביר אחר כך
        if (e.status === 503 || e.status === 507) return putSupabase(path, body, type, onProgress);
        // הקובץ לא הגיע לדרייב פעמיים (רשת, VPN או חסימה בטלפון): שולחים דרך המחסן הרגיל
        if (e.message === "not_uploaded" && body.size <= SMALL && (missed[path] = (missed[path] || 0) + 1) > 1)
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
