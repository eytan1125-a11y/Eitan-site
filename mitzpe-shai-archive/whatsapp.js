// קריאת "ייצוא צ'אט" של וואטסאפ (אנדרואיד ואייפון) והצגתו כשיחה.
// מספרי טלפון מוסתרים כבר בטלפון, לפני שמשהו נשלח.
(function (root) {
  "use strict";

  var LINE = /^[\u200e\u200f\u202a-\u202e]*\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?|לפנה"צ|אחה"צ)?\]?\s*(?:[-–]\s*)?(.*)$/;
  var PHONE = /(?:\+|\b0)\d[\d\s\-()\u00a0\u2011]{6,}\d/g;
  var MEDIA = /^[\u200e\s]*(<?(?:media omitted|המדיה לא נכללה|מדיה הושמטה)>?|(?:image|video|audio|sticker|GIF|document) omitted|(?:תמונה|סרטון|אודיו|מדבקה|מסמך|GIF) הושמט(?:ה)?)[\u200e\s]*$/i;

  function hidePhones(s) { return String(s).replace(PHONE, function (m) { return (m.match(/\d/g) || []).length >= 9 ? "[מספר הוסתר]" : m; }); }
  function clean(s) { return String(s).replace(/[\u200e\u200f\u202a-\u202e]/g, ""); }

  function parse(text, fileName) {
    var lines = String(text).replace(/^\ufeff/, "").split(/\r?\n/);
    var raw = [], firstBig = false, secondBig = false;
    lines.forEach(function (line) {
      var m = LINE.exec(line);
      if (m && +m[2] >= 1 && (m[3].length === 2 || m[3].length === 4 || m[1].length === 4)) {
        var a = +m[1], b = +m[2];
        if (m[1].length !== 4) { if (a > 12) firstBig = true; if (b > 12) secondBig = true; }
        raw.push({ p: m, rest: m[8] });
      } else if (raw.length) {
        raw[raw.length - 1].rest += "\n" + line;
      }
    });
    // בישראל היום בא לפני החודש. רק אם ברור שהחודש ראשון (אמריקאי), הופכים.
    var monthFirst = secondBig && !firstBig;
    var messages = [], senders = {};
    raw.forEach(function (r) {
      var m = r.p, d, mo, y;
      if (m[1].length === 4) { y = +m[1]; mo = +m[2]; d = +m[3]; }
      else { d = monthFirst ? +m[2] : +m[1]; mo = monthFirst ? +m[1] : +m[2]; y = +m[3]; if (y < 100) y += 2000; }
      var h = +m[4], ap = (m[7] || "").toLowerCase();
      if ((/^p/.test(ap) || ap === 'אחה"צ') && h < 12) h += 12;
      if ((/^a/.test(ap) || ap === 'לפנה"צ') && h === 12) h = 0;
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return;
      var t = y + "-" + pad(mo) + "-" + pad(d) + "T" + pad(h) + ":" + m[5];
      var rest = clean(r.rest), who = null, body = rest;
      var c = /^([^:\n]{1,60}?):\s([\s\S]*)$/.exec(rest);
      if (c) { who = c[1].trim(); body = c[2]; }
      if (who && /^[+\d\s\-()\u00a0]+$/.test(who)) who = "מספר מוסתר";
      body = body.replace(/\s+$/, "");
      var media = MEDIA.test(body);
      if (who) senders[who] = 1;
      messages.push({ t: t, who: who ? hidePhones(who) : null, text: media ? "" : hidePhones(body), media: media || undefined });
    });
    return { title: titleFrom(fileName), messages: messages, senders: Object.keys(senders).length };
  }

  function titleFrom(name) {
    var n = String(name || "").replace(/\.(txt|zip)$/i, "").replace(/^_chat$/, "");
    var m = /(?:WhatsApp Chat (?:with|-)\s*|צ'אט WhatsApp עם\s*|צ׳אט WhatsApp עם\s*)(.+)$/i.exec(n);
    return hidePhones((m ? m[1] : n).trim()).slice(0, 200) || "צ'אט וואטסאפ";
  }

  function pad(n) { return String(n).padStart(2, "0"); }

  function searchText(chat) {
    return chat.messages.map(function (m) { return (m.who ? m.who + ": " : "") + m.text; }).join("\n").slice(0, 2900000);
  }

  var MONTHS = ["ינואר","פברואר","מרץ","אפריל","מאי","יוני","יולי","אוגוסט","ספטמבר","אוקטובר","נובמבר","דצמבר"];
  function dayText(t) { return +t.slice(8, 10) + " ב" + MONTHS[+t.slice(5, 7) - 1] + " " + t.slice(0, 4); }

  // ציור השיחה בתוך אלמנט. limit: כמה הודעות להראות (לתצוגה מקדימה)
  function render(box, chat, limit) {
    box.innerHTML = "";
    box.classList.add("chat");
    var list = limit ? chat.messages.slice(0, limit) : chat.messages, lastDay = null;
    list.forEach(function (m) {
      var day = m.t.slice(0, 10);
      if (day !== lastDay) { box.appendChild(div("chat-day", dayText(m.t))); lastDay = day; }
      if (!m.who) { box.appendChild(div("chat-sys", m.text)); return; }
      var b = div("chat-msg");
      b.appendChild(div("chat-who", m.who));
      b.appendChild(div("chat-text", m.media ? "[קובץ מצורף שלא נשמר]" : m.text));
      b.appendChild(div("chat-time", m.t.slice(11, 16)));
      box.appendChild(b);
    });
    if (limit && chat.messages.length > limit) box.appendChild(div("chat-sys", "ועוד " + (chat.messages.length - limit) + " הודעות"));
  }
  function div(cls, text) { var d = document.createElement("div"); d.className = cls; d.textContent = text; return d; }

  var api = { parse: parse, searchText: searchText, render: render, hidePhones: hidePhones, dayText: dayText };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WhatsAppChat = api;
})(this);
