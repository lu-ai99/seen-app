import test from "node:test";
import assert from "node:assert/strict";
import { isDue, medicineEvents, whenText } from "../src/lib/reminders.ts";

const r = { id: "x", title: "Iron tablets", times: ["20:00:00", "08:00:00"], weekdays: [1, 2, 3, 4, 5, 6, 7], every_days: 1, starts_on: "2026-12-24", ends_on: null, is_on: true };

test("due only between the first and last day, and only when switched on", () => {
  assert.ok(isDue(r, "2026-12-24") && !isDue(r, "2026-12-23") && !isDue({ ...r, is_on: false }, "2026-12-24"));
  assert.ok(isDue({ ...r, ends_on: "2026-12-25" }, "2026-12-25") && !isDue({ ...r, ends_on: "2026-12-25" }, "2026-12-26"));
});
test("weekdays and every other day", () => {
  assert.ok(isDue({ ...r, weekdays: [7] }, "2026-12-27") && !isDue({ ...r, weekdays: [7] }, "2026-12-28")); // the 27th is a Sunday
  assert.ok(!isDue({ ...r, every_days: 2 }, "2026-12-25") && isDue({ ...r, every_days: 2 }, "2026-12-26"));
});
test("the calendar starts on the first day it is due and keeps the name out", () => {
  const events = medicineEvents({ ...r, weekdays: [1] }, false);
  assert.deepEqual(events.map((e) => [e.date, e.time, e.title]), [["2026-12-28", "08:00", "Reminder"], ["2026-12-28", "20:00", "Reminder"]]);
  assert.deepEqual(events[0].repeat.days, [1]);
  assert.equal(medicineEvents(r, true)[0].title, "Iron tablets");
  assert.deepEqual(medicineEvents({ ...r, weekdays: [1], ends_on: "2026-12-26" }, true), []);
});
test("said in words", () => assert.equal(whenText({ ...r, weekdays: [5, 1] }), "08:00, 20:00, Mon, Fri"));
