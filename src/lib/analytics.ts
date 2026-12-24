// The sums behind the Analytics screen. They count and place what was written down. They never judge a number.
const DAY = 864e5;
const at = (iso: string) => Date.parse(iso.slice(0, 10));

export const PERIODS = [
  { key: "1m", label: "Last month", days: 31 },
  { key: "3m", label: "3 months", days: 92 },
  { key: "6m", label: "6 months", days: 183 },
  { key: "1y", label: "1 year", days: 365 },
  { key: "all", label: "All time", days: null },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

/** The first day shown: never before the first thing written down, so a new record does not start with an empty year. */
export function periodStart(period: PeriodKey, today: string, days: string[]) {
  const back = PERIODS.find((p) => p.key === period)!.days;
  const first = days.reduce((a, b) => (b < a ? b : a), today);
  const from = back === null ? first : new Date(at(today) - back * DAY).toISOString().slice(0, 10);
  return from > first ? from : first;
}

export type Dot = { id: string; day: string; /** Exactly as written down. */ text: string; unit: string; /** Its place on the line, or nothing when it has no plain number in this unit. */ value: number | null; /** Set when SEEN worked the place out from another unit. */ about: string | null; range: string | null; isPrivate: boolean };

/** Where a day sits between the first day and today, from 0 to 1. */
export const place = (day: string, from: string, today: string) => (at(today) === at(from) ? 1 : Math.min(1, Math.max(0, (at(day) - at(from)) / (at(today) - at(from)))));

/** Counts the same words together, however they were typed. The most often written comes first. */
export function countWords(rows: { words: string; isPrivate?: boolean }[]) {
  const found = new Map<string, { words: string; count: number; hidden: number }>();
  for (const r of rows) {
    const key = r.words.trim().toLowerCase();
    const seen = found.get(key) ?? { words: r.words.trim(), count: 0, hidden: 0 };
    seen.count++;
    if (r.isPrivate) seen.hidden++;
    found.set(key, seen);
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.words.localeCompare(b.words));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** One bar for each month, or for each year when there are more than two years of them. */
export function countDays(days: string[], from: string, today: string) {
  const month = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const byYear = month(today) - month(from) >= 24;
  const step = byYear ? (iso: string) => Number(iso.slice(0, 4)) : month;
  const bars = Array.from({ length: step(today) - step(from) + 1 }, (_, i) => {
    const n = step(from) + i;
    return byYear ? { name: String(n), short: `’${String(n).slice(2)}`, count: 0 } : { name: `${MONTHS[n % 12]} ${Math.floor(n / 12)}`, short: MONTHS[n % 12][0], count: 0 };
  });
  for (const d of days) bars[Math.min(bars.length - 1, Math.max(0, step(d) - step(from)))].count++;
  return bars;
}
