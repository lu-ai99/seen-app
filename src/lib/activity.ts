export type ActivityRow = { id: number; person_id: string; actor_id: string | null; what: string; item_id: string | null; at: string };
export type ActivityLine = { key: number; person_id: string; actor_id: string | null; what: string; items: string[]; at: string };

/** Several of the same thing by one person on one day become one line: "added 3 papers". Rows come newest first. */
export function groupActivity(rows: ActivityRow[]) {
  const lines: ActivityLine[] = [];
  for (const r of rows) {
    const last = lines.at(-1);
    if (last && last.person_id === r.person_id && last.actor_id === r.actor_id && last.what === r.what && last.at.slice(0, 10) === r.at.slice(0, 10)) { if (r.item_id) last.items.push(r.item_id); }
    else lines.push({ key: r.id, person_id: r.person_id, actor_id: r.actor_id, what: r.what, items: r.item_id ? [r.item_id] : [], at: r.at });
  }
  return lines;
}

/** [what one is called, what several are called, the screen where it can be seen] */
const WORDS: Record<string, [string, string, string?]> = {
  record: ["added a record", "added # records", "history"], record_gone: ["deleted a record", "deleted # records"], record_back: ["brought back a record", "brought back # records", "history"],
  note: ["wrote a note", "wrote # notes", "notes"], growth: ["added a measurement", "added # measurements", "growth"], result: ["added a result", "added # results", "results"],
  picture: ["added a health picture", "added # health pictures", "pictures"], link: ["made a link", "made # links", "share"],
  medicine: ["added a medicine", "added # medicines", "profile"], medicine_stopped: ["marked a medicine as stopped", "marked # medicines as stopped", "profile"], medicine_gone: ["removed a medicine", "removed # medicines", "profile"],
  allergy: ["added an allergy", "added # allergies", "profile"], allergy_gone: ["removed an allergy", "removed # allergies", "profile"],
  condition: ["added a condition", "added # conditions", "conditions"], condition_gone: ["removed a condition", "removed # conditions", "conditions"],
  food: ["wrote about food", "wrote about food # times", "care/food"], support: ["added to the support plan", "added # things to the support plan", "care/support"],
};

export function activityWords(line: ActivityLine, nameOf: (id: string) => string) {
  const who = line.items[0] ? nameOf(line.items[0]) : "someone";
  const self = !line.items[0] || line.items[0] === line.actor_id;
  if (line.what === "access") return self ? "can open this record now" : `gave access to ${who === "You" ? "you" : who}`;
  if (line.what === "access_gone") return self ? "can no longer open this record" : `ended access for ${who === "You" ? "you" : who}`;
  const [one, many] = WORDS[line.what] ?? ["changed something", "changed # things"];
  return line.items.length > 1 ? many.replace("#", String(line.items.length)) : one;
}

export function activityHref(line: ActivityLine) {
  const to = WORDS[line.what]?.[2] ?? (line.what.startsWith("access") ? "helper" : undefined);
  if (line.what === "record" && line.items.length === 1) return `/app/record/${line.items[0]}`;
  if (to === "history") return `/app/history?person=${line.person_id}`;
  return to ? `/app/person/${line.person_id}/${to}` : `/app/person/${line.person_id}`;
}
