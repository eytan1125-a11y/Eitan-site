// ייבוא צ'אט וואטסאפ: קוראים את הקובץ בטלפון, מסתירים מספרים, ושולחים כפריט אחד שממתין לאישור של איתן.
(function () {
  "use strict";
  var CFG = window.ARCHIVE_CONFIG || {};
  var W = window.WhatsAppChat, AUTH = window.ArchiveAuth;
  var $ = function (id) { return document.getElementById(id); };
  var chat = null;

  function screen(id) {
    ["screen-upload", "screen-chat", "screen-sending", "screen-done"].forEach(function (s) { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
  }
  function err(t) { $("chat-err").textContent = t; $("chat-err").hidden = !t; }

  $("chat-open").onclick = function () { screen("screen-chat"); };
  $("chat-back").onclick = function () { chat = null; $("chat-preview").hidden = true; err(""); screen("screen-upload"); };
  $("chat-pick").onclick = function () { $("chat-input").click(); };
  $("chat-input").onchange = function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) read(f); };

  function read(file) {
    err(""); $("chat-preview").hidden = true;
    var isZip = /\.zip$/i.test(file.name) || /zip/.test(file.type);
    (isZip ? fromZip(file) : file.text().then(function (t) { return { text: t, name: file.name }; }))
      .then(function (r) {
        var c = W.parse(r.text, /^_chat|^chat\.txt$/i.test(r.name) ? file.name : r.name);
        if (c.messages.length < 1) { err("לא מצאנו בקובץ הודעות של וואטסאפ. צריך את הקובץ מ\"ייצוא צ'אט\"."); return; }
        chat = c;
        var first = c.messages[0].t, last = c.messages[c.messages.length - 1].t;
        $("chat-summary").textContent = c.messages.length + " הודעות, מ-" + W.dayText(first) + " עד " + W.dayText(last);
        $("chat-title").value = c.title;
        W.render($("chat-box"), c, 40);
        $("chat-preview").hidden = false;
      })
      .catch(function () { err("לא הצלחנו לקרוא את הקובץ. נסו לייצא שוב, \"בלי מדיה\"."); });
  }

  function loadFflate() {
    if (window.fflate) return Promise.resolve(window.fflate);
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = "vendor/fflate-0.8.2.js";
      s.onload = function () { res(window.fflate); }; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function fromZip(file) {
    return Promise.all([loadFflate(), file.arrayBuffer()]).then(function (r) {
      var files = r[0].unzipSync(new Uint8Array(r[1]), { filter: function (f) { return /\.txt$/i.test(f.name); } });
      var names = Object.keys(files);
      if (!names.length) throw new Error("no txt");
      var name = names.filter(function (n) { return /chat/i.test(n); })[0] || names[0];
      return { text: new TextDecoder("utf-8").decode(files[name]), name: name.split("/").pop() };
    });
  }

  $("chat-send").onclick = function () {
    if (!chat) return;
    var btn = $("chat-send");
    var title = $("chat-title").value.trim() || chat.title, note = $("chat-note").value.trim();
    var name = ($("who") && $("who").value.trim()) || "";
    if (!AUTH || !AUTH.live) { err("זו גרסת הדגמה, הצ'אט לא נשמר."); return; }
    btn.disabled = true; btn.textContent = "שולח…"; err("");
    var p = function (n) { return String(n).padStart(2, "0"); }, d = new Date();
    var stamp = d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "-" + p(d.getHours()) + "-" + p(d.getMinutes()) + "-" + p(d.getSeconds());
    var folder = "inbox/" + stamp + "_" + Math.random().toString(36).slice(2, 8), path = folder + "/chat.json";
    var data = { title: title, note: note, imported_at: d.toISOString(), messages: chat.messages };
    var base = CFG.supabaseUrl.replace(/\/$/, "");
    AUTH.headers({ "Content-Type": "application/json", "x-upsert": "false" }).then(function (h) {
      return fetch(base + "/storage/v1/object/" + CFG.bucket + "/" + path, { method: "POST", headers: h, body: JSON.stringify(data) });
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return AUTH.headers({ "Content-Type": "application/json", "Prefer": "return=minimal" });
    }).then(function (h) {
      return fetch(base + "/rest/v1/" + (CFG.itemsTable || "archive_items"), { method: "POST", headers: h, body: JSON.stringify({
        path: path, folder: folder, type: "chat", status: "pending",
        date: chat.messages[0].t.slice(0, 10), date_exact: true,
        title: title.slice(0, 300), name: name || null, note: note || null, search_text: W.searchText(chat)
      }) });
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      chat = null; $("chat-preview").hidden = true;
      $("done-title").textContent = "הצ'אט הגיע, תודה!";
      $("done-text").textContent = "איתן יעבור עליו, ואז הוא יופיע בארכיון.";
      screen("screen-done");
    }).catch(function () {
      err("השליחה לא הצליחה. בדקו את האינטרנט ונסו שוב.");
    }).then(function () { btn.disabled = false; btn.textContent = "שליחה לארכיון"; });
  };
})();
