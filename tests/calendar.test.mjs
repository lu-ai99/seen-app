// Run with: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { calendarFile, googleLink, isDate, isTime, outlookLink } from "../src/lib/calendar.ts";

const visit = { uid: "a@seen", title: "Appointment", date: "2026-12-31", time: "23:30", alarms: ["-P1D"] };
const lines = (events) => calendarFile(events, new Date("2026-12-24T10:00:00Z")).split("\r\n");

test("a timed visit can run past midnight and into the next year", () => {
  const l = lines([visit]);
  assert.ok(l.includes("DTSTART:20261231T233000"));
  assert.ok(l.includes("DTEND:20270101T003000"));
  assert.ok(l.includes("TRIGGER:-P1D"));
  assert.match(googleLink(visit), /dates=20261231T233000%2F20270101T003000/);
});
test("a visit without a time takes the whole day", () => {
  const l = lines([{ ...visit, time: null }]);
  assert.ok(l.includes("DTSTART;VALUE=DATE:20261231") && l.includes("DTEND;VALUE=DATE:20270101"));
  assert.match(outlookLink({ ...visit, time: null }), /allday=true/);
});
test("medicine times repeat, on chosen days, until the last day", () => {
  const at = (repeat) => lines([{ ...visit, repeat }]).find((x) => x.startsWith("RRULE"));
  assert.equal(at({}), "RRULE:FREQ=DAILY");
  assert.equal(at({ days: [1, 4], until: "2027-01-10" }), "RRULE:FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270110T235959");
  assert.equal(at({ every: 2 }), "RRULE:FREQ=DAILY;INTERVAL=2");
  assert.equal(at({ days: [0, 1, 2, 3, 4, 5, 6] }), "RRULE:FREQ=DAILY");
});
test("text cannot add lines of its own, and long Arabic lines are folded without breaking a letter", () => {
  const title = "a, b; c\\d\r\nATTENDEE:x " + "موعد ".repeat(30);
  const file = calendarFile([{ ...visit, title }]);
  assert.ok(!file.split("\r\n").some((l) => l.startsWith("ATTENDEE")));
  for (const l of file.split("\r\n")) assert.ok(Buffer.byteLength(l) <= 75);
  assert.ok(file.replace(/\r\n /g, "").includes("SUMMARY:a\\, b\\; c\\\\d\\nATTENDEE:x " + "موعد ".repeat(30)));
});
test("links keep spaces and special letters", () => {
  assert.equal(new URL(googleLink({ ...visit, title: "Eye & skin" })).searchParams.get("text"), "Eye & skin");
  assert.ok(!outlookLink({ ...visit, title: "Eye doctor" }).includes("+"));
});
test("only real days and times are accepted", () => {
  assert.ok(isDate("2028-02-29") && !isDate("2027-02-29") && !isDate("x") && !isDate(null));
  assert.ok(isTime("09:05") && !isTime("24:00") && !isTime("9:05"));
});
