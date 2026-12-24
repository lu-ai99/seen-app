// Results copied by hand from a paper. SEEN keeps the number exactly as printed. When two papers use different units
// it can show the same number in the other unit, always marked as worked out by SEEN. It never says high, low or normal.

type Unit = { unit: string; /** Turns a number in the first unit of the list into this one. */ from: (n: number) => number; back: (n: number) => number };
const times = (unit: string, k: number): Unit => ({ unit, from: (n) => n * k, back: (n) => n / k });
/** mg/dL to mmol/L is 10 divided by the weight of one mole, in grams. The other pairs only move the decimal point. */
const mol = (unit: string, grams: number, k: number) => times(unit, k / grams);

/** Only tests where one fixed sum is right for every lab. Anything else stays in its own unit. */
export const TESTS: { name: string; units: Unit[] }[] = [
  { name: "Blood sugar", units: [times("mg/dL", 1), mol("mmol/L", 180.156, 10)] },
  { name: "HbA1c", units: [times("%", 1), { unit: "mmol/mol", from: (n) => (n - 2.152) / 0.09148, back: (n) => n * 0.09148 + 2.152 }] },
  { name: "Haemoglobin", units: [times("g/dL", 1), times("g/L", 10)] },
  { name: "Ferritin", units: [times("ng/mL", 1), times("µg/L", 1)] },
  { name: "Iron", units: [times("µg/dL", 1), mol("µmol/L", 55.845, 10)] },
  { name: "Vitamin D", units: [times("ng/mL", 1), mol("nmol/L", 400.64, 1000)] },
  { name: "Vitamin B12", units: [times("pg/mL", 1), mol("pmol/L", 1355.4, 1000)] },
  { name: "TSH", units: [times("mIU/L", 1), times("µIU/mL", 1)] },
  { name: "Total cholesterol", units: [times("mg/dL", 1), mol("mmol/L", 386.65, 10)] },
  { name: "LDL cholesterol", units: [times("mg/dL", 1), mol("mmol/L", 386.65, 10)] },
  { name: "HDL cholesterol", units: [times("mg/dL", 1), mol("mmol/L", 386.65, 10)] },
  { name: "Triglycerides", units: [times("mg/dL", 1), mol("mmol/L", 885.4, 10)] },
  { name: "Creatinine", units: [times("mg/dL", 1), mol("µmol/L", 113.12, 10000)] },
  { name: "Uric acid", units: [times("mg/dL", 1), mol("µmol/L", 168.11, 10000)] },
  { name: "Calcium", units: [times("mg/dL", 1), mol("mmol/L", 40.078, 10)] },
  { name: "CRP", units: [times("mg/L", 1), times("mg/dL", 0.1)] },
];
export const UNITS = [...new Set(TESTS.flatMap((t) => t.units.map((u) => u.unit)))];

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Labs write µ in three ways, and capitals differ. */
const plain = (u: string | null | undefined) => (u ?? "").toLowerCase().replace(/[µμ]/g, "u").replace(/\bmc?g(?=\/)/g, (m) => (m === "mcg" ? "ug" : m)).replace(/\s/g, "");
const known = (test: string) => TESTS.find((t) => sameName(t.name, test))?.units ?? [];
const find = (units: Unit[], unit: string | null | undefined) => units.find((u) => plain(u.unit) === plain(unit));
export const sameUnit = (a: string | null | undefined, b: string | null | undefined) => plain(a) === plain(b);

/** The same amount in another unit, or nothing when SEEN has no safe sum for it. */
export function convert(test: string, value: number, from: string | null, to: string | null): number | null {
  if (sameUnit(from, to)) return value;
  const a = find(known(test), from), b = find(known(test), to);
  return a && b ? b.from(a.back(value)) : null;
}

/** The units one test can be shown in, starting with the ones it was written in. */
export function unitsFor(test: string, written: (string | null)[]) {
  const list: string[] = [];
  const all = known(test);
  for (const u of [...written.filter((w): w is string => !!w), ...(written.some((w) => find(all, w)) ? all.map((k) => k.unit) : [])]) if (!list.some((l) => sameUnit(l, u))) list.push(u);
  return list;
}

export const round = (n: number) => String(Number(n.toPrecision(3)));

/**
 * The number in what was typed. Empty for "<0,5" or "negative", which are kept as words.
 * "150,000" could be a hundred and fifty or a hundred and fifty thousand, so it is asked again ("unclear").
 */
export function readNumber(typed: string): number | null | "unclear" {
  const t = typed.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/\s/g, "");
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) return "unclear";
  return /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null;
}

export type LabValue = { id: string; name: string; printed: string; value: number | null; unit: string | null; printed_range: string | null; measured_on: string; record_id: string | null; part: string | null };

/** One entry for each test, by name, the last one written first. */
export function byTest(rows: LabValue[]) {
  const tests = new Map<string, LabValue[]>();
  for (const r of [...rows].sort((a, b) => (a.measured_on < b.measured_on ? 1 : -1))) {
    const key = r.name.trim().toLowerCase();
    tests.set(key, [...(tests.get(key) ?? []), r]);
  }
  return [...tests.values()];
}
export const asPrinted = (v: { printed: string; unit: string | null }) => [v.printed, v.unit].filter(Boolean).join(" ");
