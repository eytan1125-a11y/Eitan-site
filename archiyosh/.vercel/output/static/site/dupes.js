// תמונות כפולות: מחשב לכל תמונה "טביעת אצבע" קטנה (איפה בהיר ואיפה כהה), ומוצא תמונות שהטביעה שלהן כמעט זהה.
// כך נתפסת גם אותה תמונה שהוקטנה או עברה בוואטסאפ. שום דבר לא יורד לבד: איתן רואה זו ליד זו ומחליט.
(function () {
  "use strict";
  var D = window.PhotoDupes = {};
  var COLS = 17, ROWS = 16, CELL = 8;
  D.MAX_DIFF = 45; // מתוך 256. בבדיקה על 20 תמונות: אותה תמונה מוקטנת עד 14, חתוכה מעט 21 עד 54, תמונות שונות מ-76

  D.print = function (blob) {
    return createImageBitmap(blob, { imageOrientation: "from-image" }).then(function (bmp) {
      var c = document.createElement("canvas"), W = COLS * CELL, H = ROWS * CELL, x = c.getContext("2d", { willReadFrequently: true });
      c.width = W; c.height = H;
      x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
      x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, W, H);
      var out = { w: bmp.width, h: bmp.height }, d = x.getImageData(0, 0, W, H).data, cells = [];
      if (bmp.close) bmp.close();
      for (var i = 0; i < COLS * ROWS; i++) cells.push(0);
      for (var y = 0; y < H; y++) for (var k = 0; k < W; k++) {
        var o = (y * W + k) * 4;
        cells[Math.floor(y / CELL) * COLS + Math.floor(k / CELL)] += d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114;
      }
      var hex = "", nib = 0, n = 0;
      for (var r = 0; r < ROWS; r++) for (var q = 0; q < COLS - 1; q++) {
        nib = nib << 1 | (cells[r * COLS + q] > cells[r * COLS + q + 1] ? 1 : 0);
        if (++n % 4 === 0) { hex += nib.toString(16); nib = 0; }
      }
      out.print = hex;
      return out;
    });
  };

  D.diff = function (a, b) {
    var n = 0;
    for (var i = 0; i < a.length; i++) for (var v = parseInt(a[i], 16) ^ parseInt(b[i], 16); v; v &= v - 1) n++;
    return n;
  };

  // photos: [{ path, print, differs_from }]. מחזיר קבוצות של שתיים ומעלה
  D.groups = function (photos) {
    var left = photos.slice(), out = [];
    function same(a, b) {
      return (a.differs_from || []).indexOf(b.path) < 0 && (b.differs_from || []).indexOf(a.path) < 0 && D.diff(a.print, b.print) <= D.MAX_DIFF;
    }
    while (left.length) {
      var g = [left.shift()];
      for (var i = 0; i < g.length; i++) left = left.filter(function (p) { if (!same(g[i], p)) return true; g.push(p); return false; });
      if (g.length > 1) out.push(g);
    }
    return out;
  };
})();
