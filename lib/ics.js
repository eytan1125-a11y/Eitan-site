// A small reader for the one question the site asks: is there a shoot on this date?
// Same rule as the "בוט הלקוחות" app: an all-day event, or a title that names a shoot, takes the day.
const SHOOT = /צילום|צילומי|חתונה|חתונת|מצווה|תפוס/;
const israelDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" });

const dash = (v) => `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
const nextDay = (iso) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Local date in Israel of an iCal date value ("20270401", "20270401T160000Z", "20270401T190000"). */
function dayOf(value) {
  if (!value.endsWith("Z")) return dash(value);
  const [, h, m] = value.match(/T(\d\d)(\d\d)/);
  return israelDay.format(new Date(`${dash(value)}T${h}:${m}:00Z`));
}

export function isBooked(ics, date) {
  const lines = ics.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  let ev = null;
  let nested = 0;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") { ev = {}; nested = 0; continue; }
    if (!ev) continue;
    if (line.startsWith("BEGIN:")) { nested++; continue; } // alarms inside the event
    if (line === "END:VEVENT") { if (takes(ev, date)) return true; ev = null; continue; }
    if (line.startsWith("END:")) { nested--; continue; }
    if (nested) continue;
    const m = line.match(/^([A-Z-]+)(?:;[^:]*)?:(.*)$/);
    if (m && !(m[1] in ev)) ev[m[1]] = m[2];
  }
  return false;
}

function takes(ev, date) {
  if (!ev.DTSTART || ev.STATUS === "CANCELLED" || ev.STATUS === "TENTATIVE") return false;
  if (ev.RRULE) return false; // weekly routines and yearly dates never block a shoot
  const start = dayOf(ev.DTSTART);
  if (ev.DTSTART.length === 8) {
    if (ev.TRANSP === "TRANSPARENT" && !SHOOT.test(ev.SUMMARY || "")) return false;
    const end = ev.DTEND ? dash(ev.DTEND) : nextDay(start); // the end day itself is free
    return date >= start && date < end;
  }
  return start === date && SHOOT.test(ev.SUMMARY || "");
}
