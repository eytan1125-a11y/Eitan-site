// סרטון שגדול מהמותר: מקטינים אותו בטלפון לפני השליחה, במקום לדחות אותו.
// מחזיר Blob של MP4 שנכנס בגבול, או נכשל אם הטלפון לא יודע או שהסרטון ארוך מדי.
(function () {
  "use strict";
  var MIN_RATE = 500000; // פחות מזה התמונה כבר לא שווה צפייה
  // הצד הקצר של התמונה לפי כמה מקום יש לכל שנייה
  function side(rate) { return rate >= 4e6 ? 1080 : rate >= 1.5e6 ? 720 : 480; }

  function lib() {
    if (window.Mediabunny) return Promise.resolve(window.Mediabunny);
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = "vendor/mediabunny-1.66.8.js";
      s.onload = function () { res(window.Mediabunny); }; s.onerror = rej; document.head.appendChild(s);
    });
  }

  window.shrinkVideo = async function (file, maxBytes, onProgress) {
    if (!window.VideoEncoder) throw new Error("unsupported");
    var M = await lib();
    var input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
    var secs = await input.computeDuration();
    var track = await input.getPrimaryVideoTrack();
    if (!track || !(secs > 0)) throw new Error("unreadable");
    var w = track.displayWidth, h = track.displayHeight, short = Math.min(w, h);
    var hasSound = !!(await input.getPrimaryAudioTrack());
    // הטלפון לא תמיד מדייק בגודל, אז אם יצא גדול מדי מנסים שוב עם פחות
    for (var part = 0.88; part > 0.5; part -= 0.18) {
      var rate = Math.min(8e6, Math.floor(maxBytes * 8 * part / secs - (hasSound ? 200000 : 0)));
      if (rate < MIN_RATE) throw new Error("too_long");
      var s = Math.min(short, side(rate)), scale = s / short;
      var even = function (n) { return Math.round(n * scale / 2) * 2; };
      if (!(await M.canEncodeVideo("avc", { width: even(w), height: even(h), bitrate: rate }))) throw new Error("unsupported");
      var target = new M.BufferTarget();
      var conv = await M.Conversion.init({
        input: input, output: new M.Output({ format: new M.Mp4OutputFormat({ fastStart: "in-memory" }), target: target }),
        video: { codec: "avc", width: even(w), height: even(h), fit: "contain", bitrate: rate, frameRate: 30, forceTranscode: true }
      });
      // לא שולחים סרטון שאיבד בדרך את הקול או את התמונה
      if (!conv.isValid || conv.discardedTracks.some(function (d) { return d.track.type === "audio" || d.track === track; })) throw new Error("unsupported");
      conv.onProgress = onProgress;
      await conv.execute();
      if (target.buffer.byteLength <= maxBytes) return new Blob([target.buffer], { type: "video/mp4" });
    }
    throw new Error("too_big");
  };
})();
