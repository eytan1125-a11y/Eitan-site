import { test } from "node:test";
import assert from "node:assert/strict";
import { isBooked } from "../lib/ics.js";

const cal = (...events) => ["BEGIN:VCALENDAR", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const allDay = ["DTSTART;VALUE=DATE:20270401", "DTEND;VALUE=DATE:20270402", "STATUS:CONFIRMED", "SUMMARY:צילום חתונה", "TRANSP:OPAQUE"];

test("an all-day shoot takes its day and not the ones around it", () => {
  assert.equal(isBooked(cal(allDay), "2027-04-01"), true);
  assert.equal(isBooked(cal(allDay), "2027-04-02"), false);
  assert.equal(isBooked(cal(allDay), "2027-03-31"), false);
});
test("a timed shoot counts by its date in Israel", () => {
  const ev = ["DTSTART:20270609T213000Z", "DTEND:20270610T013000Z", "SUMMARY:צילום בר מצווה"]; // 00:30 on 10 June
  assert.equal(isBooked(cal(ev), "2027-06-10"), true);
  assert.equal(isBooked(cal(ev), "2027-06-09"), false);
});
test("ordinary meetings, routines, maybes and cancelled events leave the day free", () => {
  assert.equal(isBooked(cal(["DTSTART;TZID=Asia/Jerusalem:20270401T193000", "SUMMARY:לימוד"]), "2027-04-01"), false);
  assert.equal(isBooked(cal(["DTSTART;VALUE=DATE:20270401", "RRULE:FREQ=YEARLY", "SUMMARY:יום הולדת"]), "2027-04-01"), false);
  assert.equal(isBooked(cal([...allDay.filter((l) => !l.startsWith("STATUS")), "STATUS:TENTATIVE"]), "2027-04-01"), false);
  assert.equal(isBooked(cal([...allDay.filter((l) => !l.startsWith("STATUS")), "STATUS:CANCELLED"]), "2027-04-01"), false);
});
test("folded lines and alarms are read correctly", () => {
  const ics = cal(["DTSTART;TZID=Asia/Jerusalem:20270401T190000", "SUMMARY:ערב של חת\r\n ונה", "BEGIN:VALARM", "SUMMARY:x", "END:VALARM"]);
  assert.equal(isBooked(ics, "2027-04-01"), true);
});
