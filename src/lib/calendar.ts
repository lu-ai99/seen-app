// Calendar entries that work without connecting an account: a file for Apple, Outlook and any other calendar,
// and links that open Google Calendar or Outlook with everything filled in.
// Times are written without a time zone on purpose: 10:00 stays 10:00 wherever the phone is.

export type CalendarEvent = {
  uid: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, or nothing for the whole day */
  time?: string | null;
  minutes?: number;
  place?: string | null;
  /** How often it comes back. Days are 0 (Sunday) to 6; none means every day. */
  repeat?: { days?: number[]; every?: number; until?: string | null } | null;
  /** iCalendar durations measured from the start, for example "-P1D" */
  alarms?: string[];
};

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
export const isTime = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Local start and end, as YYYY-MM-DDTHH:MM:00, or plain days for something that lasts the whole day. */
function span(e: CalendarEvent): [string, string] {
  if (!e.time) return [e.date, new Date(Date.parse(`${e.date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)];
  const start = Date.parse(`${e.date}T${e.time}:00Z`);
  const text = (ms: number) => new Date(ms).toISOString().slice(0, 19);
  return [text(start), text(start + (e.minutes ?? 60) * 60000)];
}

const compact = (s: string) => s.replace(/[-:]/g, "");
const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/([;,])/g, "\\$1");

/** Calendar files allow 75 bytes on a line. Arabic letters take two each, so bytes are counted, not letters. */
function fold(line: string) {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let now = "", size = 0;
  for (const c of line) {
    const n = bytes.encode(c).length;
    if (size + n > 74) { out.push(now); now = " "; size = 1; }
    now += c; size += n;
  }
  return [...out, now].join("\r\n");
}

function rule(e: CalendarEvent) {
  const { days, every = 1, until } = e.repeat!;
  const some = days?.length && days.length < 7;
  return ["RRULE:FREQ=" + (some && every === 1 ? "WEEKLY" : "DAILY"), every > 1 && `INTERVAL=${every}`, some && "BYDAY=" + days.map((d) => DAYS[d]).join(","),
    until && "UNTIL=" + compact(until) + (e.time ? "T235959" : "")].filter(Boolean).join(";");
}

export function calendarFile(events: CalendarEvent[], stamp = new Date()) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SEEN//SEEN//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events) {
    const [start, end] = span(e).map(compact);
    const type = e.time ? "" : ";VALUE=DATE";
    lines.push("BEGIN:VEVENT", `UID:${e.uid}`, `DTSTAMP:${compact(stamp.toISOString().slice(0, 19))}Z`,
      `DTSTART${type}:${start}`, `DTEND${type}:${end}`, `SUMMARY:${escape(e.title)}`);
    if (e.place) lines.push(`LOCATION:${escape(e.place)}`);
    if (e.repeat) lines.push(rule(e));
    lines.push("CLASS:PRIVATE");
    for (const a of e.alarms ?? []) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(e.title)}`, `TRIGGER:${a}`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

export function googleLink(e: CalendarEvent) {
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: span(e).map(compact).join("/") });
  if (e.place) q.set("location", e.place);
  if (e.repeat) q.set("recur", rule(e));
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function outlookLink(e: CalendarEvent) {
  const [start, end] = span(e);
  const q = new URLSearchParams({ path: "/calendar/action/compose", rru: "addevent", subject: e.title, startdt: start, enddt: end });
  if (!e.time) q.set("allday", "true");
  if (e.place) q.set("location", e.place);
  // Outlook reads a plus sign as a plus sign, not as a space
  return `https://outlook.live.com/calendar/0/deeplink/compose?${q.toString().replace(/\+/g, "%20")}`;
}

/** A reminder the evening before and two hours before, or at nine the morning before when there is no time. */
export const VISIT_ALARMS = (time?: string | null) => (time ? ["-P1D", "-PT2H"] : ["-PT15H"]);
