"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Submit } from "@/components/buttons";
import { localNow } from "@/components/LocalNow";
import { isDue, type Reminder } from "@/lib/reminders";
import { addNote } from "@/app/app/care-actions";

type Visit = { id: string; title: string; day: string; time: string | null; whose: string };
type Taken = { person_id: string; title: string; happened_on: string; happened_at: string | null };

const minute = (change: () => void) => { const t = setInterval(change, 60000); return () => clearInterval(t); };

/** What is due today, by the clock of this phone. SEEN writes down what was taken; it never says to take more. */
export function Today({ reminders, taken, visits, names, canWrite }: {
  reminders: Reminder[]; taken: Taken[]; visits: Visit[]; names: Record<string, string>; canWrite: string[];
}) {
  const now = useSyncExternalStore(minute, () => Object.values(localNow()).join(" "), () => "");
  if (!now) return null;
  const [day, time] = now.split(" ");
  const tomorrow = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const due = reminders.filter((r) => isDue(r, day)).flatMap((r) => {
    const written = taken.filter((n) => n.person_id === r.person_id && n.title === r.title && n.happened_on === day);
    return [...r.times].sort().map((t, i) => ({ key: r.id + t, r, t: t.slice(0, 5), done: written[i] }));
  }).sort((a, b) => (a.t < b.t ? -1 : 1));
  const soon = visits.filter((v) => v.day === day || v.day === tomorrow);
  if (!due.length && !soon.length) return null;
  return (
    <section>
      <h2>Today</h2>
      {soon.map((v) => (
        <Link key={v.id} href={`/app/record/${v.id}`} className="line">
          <span><strong>{v.title}</strong><br /><span className="small muted">{[v.day === day ? "Today" : "Tomorrow", v.time, v.whose].filter(Boolean).join(", ")}</span></span>
        </Link>
      ))}
      {due.map(({ key, r, t, done }) => (
        <div key={key} className="line">
          <span><strong>{r.title}</strong><br /><span className="small muted">{[t, names[r.person_id]].filter(Boolean).join(", ")}{done ? `. Written down${done.happened_at ? ` at ${done.happened_at.slice(0, 5)}` : ""}` : ""}</span></span>
          {done ? <Check aria-label="Done" /> : canWrite.includes(r.person_id) && (
            <form action={addNote}>
              <input type="hidden" name="person_id" value={r.person_id} /><input type="hidden" name="kind" value="medicine" /><input type="hidden" name="from" value="home" />
              <input type="hidden" name="medicine" value="other" /><input type="hidden" name="other" value={r.title} />
              <input type="hidden" name="happened_on" value={day} /><input type="hidden" name="happened_at" value={time} />
              <Submit className="link" busy="Saving">{names[r.person_id] ? "Given" : "I took it"}</Submit>
            </form>
          )}
        </div>
      ))}
    </section>
  );
}
