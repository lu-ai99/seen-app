import assert from "node:assert/strict";
import test from "node:test";
import { convert, readNumber, round, unitsFor } from "../src/lib/results.ts";

test("known pairs give the numbers labs print", () => {
  // Pairs from the usual conversion tables
  for (const [name, n, from, to, want] of [
    ["Blood sugar", 100, "mg/dL", "mmol/L", "5.55"], ["Blood sugar", 7, "mmol/L", "mg/dL", "126"], ["HbA1c", 6.5, "%", "mmol/mol", "47.5"], ["HbA1c", 53, "mmol/mol", "%", "7"],
    ["Haemoglobin", 12.5, "g/dL", "g/L", "125"], ["Vitamin D", 30, "ng/mL", "nmol/L", "74.9"], ["Vitamin B12", 200, "pg/mL", "pmol/L", "148"], ["Total cholesterol", 200, "mg/dL", "mmol/L", "5.17"],
    ["Triglycerides", 150, "mg/dL", "mmol/L", "1.69"], ["Creatinine", 1, "mg/dL", "µmol/L", "88.4"], ["Uric acid", 6, "mg/dL", "umol/L", "357"], ["Calcium", 10, "mg/dL", "mmol/L", "2.5"],
    ["Iron", 100, "µg/dL", "µmol/L", "17.9"], ["CRP", 1, "mg/dL", "mg/L", "10"], ["Ferritin", 12, "ng/mL", "mcg/L", "12"],
  ]) assert.equal(round(convert(name, n, from, to)), want, `${name} ${n} ${from}`);
});
test("no guess when the test or unit is not known", () => {
  assert.equal(convert("Something", 1, "mg/dL", "mmol/L"), null);
  assert.equal(convert("Blood sugar", 1, "mg/dL", "g/L"), null);
  assert.equal(convert("Blood sugar", 1, null, "mmol/L"), null);
  assert.deepEqual(unitsFor("Something", ["U/L", "u/l", null]), ["U/L"]);
  assert.deepEqual(unitsFor("blood sugar ", ["mmol/L"]), ["mmol/L", "mg/dL"]);
});
test("numbers as people type them", () => {
  assert.equal(readNumber("5,4"), 5.4); assert.equal(readNumber("0,250"), 0.25); assert.equal(readNumber("1.234"), 1.234); assert.equal(readNumber("١٢٫٥"), 12.5);
  assert.equal(readNumber("150,000"), "unclear"); assert.equal(readNumber("<0.5"), null); assert.equal(readNumber("negative"), null);
});
