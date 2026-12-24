import type { CalendarEvent } from "@/lib/calendar";

export type Reminder = {
  id: string; person_id: string; title: string; times: string[]; weekdays: number[]; every_days: number;
  starts_on: string; ends_on: string | null; is_on: boolean; medication_id: string | null;
};

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Is there anything to take on this day? Days run from Monday, 1, to Sunday, 7. */
export function isDue(r: Pick<Reminder, "weekdays" | "every_days" | "starts_on" | "ends_on" | "is_on">, day: string) {
  if (!r.is_on || day < r.starts_on || (r.ends_on && day > r.ends_on)) return false;
  return r.weekdays.includes(new Date(ms(day)).getUTCDay() || 7) && ((ms(day) - ms(r.starts_on)) / 86400000) % r.every_days === 0;
}

/** The first day it is due, so a calendar does not show it a day too early. */
function firstDay(r: Reminder) {
  for (let i = 0; i < 366 * 2; i++) {
    const day = new Date(ms(r.starts_on) + i * 86400000).toISOString().slice(0, 10);
    if (isDue({ ...r, is_on: true }, day)) return day;
  }
  return null;
}

/** One repeating entry for each time of day. It names the medicine only when asked. */
export function medicineEvents(r: Reminder, named: boolean): CalendarEvent[] {
  const date = firstDay(r);
  return !date ? [] : [...r.times].sort().map((t, i) => ({
    uid: `${r.id}-${i}@seen`, title: named ? r.title : "Reminder", date, time: t.slice(0, 5), minutes: 10, alarms: ["PT0S"],
    repeat: { days: r.weekdays.map((d) => d % 7), every: r.every_days, until: r.ends_on },
  }));
}

export function whenText(r: Reminder) {
  const days = r.every_days > 1 ? `every ${r.every_days} days` : r.weekdays.length === 7 ? "every day" : [...r.weekdays].sort().map((d) => WEEKDAYS[d - 1]).join(", ");
  return `${[...r.times].sort().map((t) => t.slice(0, 5)).join(", ")}, ${days}`;
}
