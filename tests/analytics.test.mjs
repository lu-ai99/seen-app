import assert from "node:assert/strict";
import test from "node:test";
import { countDays, countWords, periodStart, place } from "../src/lib/analytics.ts";

const today = "2026-12-24";
test("a period starts no earlier than the first thing written down", () => {
  assert.equal(periodStart("3m", today, ["2020-01-01"]), "2026-09-23");
  assert.equal(periodStart("1y", today, ["2026-10-01", "2026-05-02"]), "2026-05-02");
  assert.equal(periodStart("all", today, ["2019-03-04", "2026-05-02"]), "2019-03-04");
  assert.equal(periodStart("1y", today, []), today);
});
test("days sit between the first day and today", () => {
  assert.equal(place("2026-12-14", "2026-12-04", today), 0.5);
  assert.equal(place(today, today, today), 1);
  assert.equal(place("2026-12-25", "2026-12-04", today), 1);
});
test("the same words count together and private ones are remembered", () => {
  assert.deepEqual(countWords([{ words: "Rash" }, { words: "fever " }, { words: "Fever", isPrivate: true }]), [{ words: "fever", count: 2, hidden: 1 }, { words: "Rash", count: 1, hidden: 0 }]);
});
test("visits are counted by month, then by year", () => {
  const m = countDays(["2026-11-03", "2026-12-01", "2026-12-20"], "2026-10-24", today);
  assert.deepEqual(m.map((b) => [b.name, b.count]), [["October 2026", 0], ["November 2026", 1], ["December 2026", 2]]);
  assert.deepEqual(countDays(["2024-02-01"], "2024-01-01", today).map((b) => [b.name, b.count]), [["2024", 1], ["2025", 0], ["2026", 0]]);
});
