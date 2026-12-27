// GET /api/availability?date=YYYY-MM-DD  →  { configured, booked }
// Reads Eytan's Google Calendar through its secret iCal address (env var CALENDAR_ICS_URL).
// Only "booked" yes/no ever leaves the server: no titles, names or times.
import { isBooked } from "../lib/ics.js";

const json = (body, status, cache) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache },
  });

export async function GET(request) {
  const date = new URL(request.url).searchParams.get("date") || "";
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) return json({ error: "bad_date" }, 400, "no-store");

  const url = process.env.CALENDAR_ICS_URL;
  if (!url) return json({ configured: false, booked: null }, 200, "no-store");
  if (!url.startsWith("https://calendar.google.com/calendar/ical/")) return json({ error: "bad_config" }, 500, "no-store");

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const text = res.ok ? await res.text() : "";
    if (!text.startsWith("BEGIN:VCALENDAR")) throw new Error("calendar answered " + res.status);
    return json({ configured: true, booked: isBooked(text, date) }, 200, "public, s-maxage=300");
  } catch (err) {
    console.error("availability:", err.name, err.message); // never log the address
    return json({ error: "calendar_unavailable" }, 502, "no-store");
  }
}
