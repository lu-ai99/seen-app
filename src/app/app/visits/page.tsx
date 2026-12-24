import Link from "next/link";
import { AddLink, Back, Head, RecordRow } from "@/components/ui";
import { ExtraClosed } from "@/components/ExtraClosed";
import { getPeople, requireFamily, shortName } from "@/lib/family";
import { clock, formatDate, isPlanned, specialtyName, todayIso } from "@/lib/constants";
import { isOpenFor, openFor } from "@/lib/plan";

export const metadata = { title: "Everyone’s visits" };
const BEFORE = 30;

/** Gathers visits each person's history already shows the reader. A private visit stays where it is unless it was shared by name. */
export default async function Visits({ searchParams }: { searchParams: Promise<{ who?: string; before?: string }> }) {
  const { who, before } = await searchParams;
  const { supabase } = await requireFamily();
  const { me, people } = await getPeople();
  const head = <><Back href="/app" /><Head title="Everyone’s visits" sub="Yours, and the people whose records you can open." /></>;
  const open = await openFor("all_visits");
  if (!open.length) {
    return <>{head}<ExtraClosed why="extra" extra="all_visits" comes="One list of everyone’s visits comes" name="" from={null}>Each person’s own visits stay in their history on every plan.</ExtraClosed></>;
  }
  const shown = people.filter((p) => p.seesHistory && isOpenFor(open, p.id)).sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id));
  const one = shown.find((p) => p.id === who);
  const today = todayIso();
  const base = () => supabase.from("records").select("id, type, title, record_date, visit_time, country, provider, specialty, person_id").eq("type", "visit").in("person_id", one ? [one.id] : shown.map((p) => p.id));
  const [next, past] = await Promise.all([
    base().gte("record_date", today).order("record_date").order("visit_time", { nullsFirst: true }),
    before ? base().or(`record_date.lt.${today},record_date.is.null`).order("record_date", { ascending: false, nullsFirst: false }).limit(BEFORE) : null,
  ]);
  if (next.error || past?.error) throw new Error("Could not load the visits");
  const label = (id: string) => (id === me?.id ? "Me" : shortName(people.find((p) => p.id === id)));
  const href = (q: Record<string, string | undefined>) => { const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])); return `/app/visits${s.size ? `?${s}` : ""}`; };
  const row = (v: NonNullable<typeof next.data>[number]) => (
    <RecordRow key={v.id} record={{ ...v, country: null, record_date: isPlanned(v, today) ? null : v.record_date }} undated={isPlanned(v, today)}
      note={[label(v.person_id), clock(v.visit_time), specialtyName(v.specialty) !== v.title && specialtyName(v.specialty), v.provider].filter(Boolean).join(", ")} />
  );
  const days = [...new Set(next.data.map((v) => v.record_date!))];
  return (
    <>
      {head}
      {shown.length > 1 && (
        <nav className="chips" aria-label="Whose visits">
          <Link className="chip" href={href({ before })} aria-current={!one ? "true" : undefined}>Everyone</Link>
          {shown.map((p) => <Link key={p.id} className="chip" href={href({ who: p.id, before })} aria-current={p.id === one?.id ? "true" : undefined}>{label(p.id)}</Link>)}
        </nav>
      )}
      {days.map((d) => <section key={d}><h2>{d === today ? "Today" : formatDate(d, true)}</h2>{next.data.filter((v) => v.record_date === d).map(row)}</section>)}
      {!days.length && <p className="note">No visits coming up.</p>}
      {shown.some((p) => p.canEdit) && <AddLink href={`/app/visit${one?.canEdit ? `?person=${one.id}` : ""}`}>Add a visit</AddLink>}
      {past ? (
        <section><h2>Before today</h2>{past.data!.map(row)}{!past.data!.length && <p className="muted">None written down.</p>}
          {past.data!.length === BEFORE && <p className="small muted">The last {BEFORE}. Older ones are in each person’s history.</p>}</section>
      ) : <Link className="link" href={href({ who: one?.id, before: "1" })} scroll={false}>Show visits before today</Link>}
    </>
  );
}
