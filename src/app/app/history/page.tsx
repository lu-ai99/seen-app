import Link from "next/link";
import { AddLink, Head, Message, RecordRow, type RecordRowData } from "@/components/ui";
import { PersonChips } from "@/components/PersonChips";
import { pickPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { RECORD_TYPES, isPlanned, todayIso } from "@/lib/constants";

export const metadata = { title: "History" };

export default async function History({ searchParams }: { searchParams: Promise<{ type?: string; person?: string; deleted?: string }> }) {
  const { type, person: asked, deleted } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, people, me, isMe } = await pickPerson(asked, (p) => p.seesHistory);
  if (!person) return <Head title="History" sub="Add someone first, then their records show here." />;

  const { data, error } = await supabase.from("records").select("id, type, title, record_date, country").eq("person_id", person.id)
    .order("record_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
  if (error) throw new Error("Could not load the history");
  const all = (data ?? []) as RecordRowData[];
  const kind = RECORD_TYPES.find((t) => t.value === type);
  const rows = kind ? all.filter((r) => r.type === kind.value) : all;
  const today = todayIso();
  const planned = rows.filter((r) => isPlanned(r, today)).reverse();
  const past = rows.filter((r) => !isPlanned(r, today));
  const href = (t?: string) => {
    const q = new URLSearchParams();
    if (!isMe) q.set("person", person.id);
    if (t) q.set("type", t);
    return `/app/history${q.size ? `?${q}` : ""}`;
  };

  const vaccines = kind?.value === "vaccine";
  const word = vaccines ? "vaccinations" : "history";

  return (
    <>
      <Head title={isMe ? `My ${word}` : `${firstName(person.full_name)}’s ${word}`} sub={(person.from ? `${person.from}. ` : "") + (vaccines ? "What was given, when and where." : "Every record, newest first.")} />
      <Message saved={deleted && "Deleted. You can bring it back for 30 days, in My data."} />
      {people.length > 1 && <PersonChips people={people} me={me} current={person.id} path="/app/history" />}
      <nav className="chips" aria-label="Kind of record">
        <Link className="chip" href={href()} aria-current={!kind ? "true" : undefined}>All</Link>
        {RECORD_TYPES.filter((t) => t.value !== "other" || all.some((r) => r.type === "other")).map((t) => (
          <Link key={t.value} className="chip" href={href(t.value)} aria-current={kind?.value === t.value ? "true" : undefined}>{t.plural}</Link>
        ))}
      </nav>
      {planned.length > 0 && <section><h2>Coming up</h2>{planned.map((r) => <RecordRow key={r.id} record={r} note="Planned" />)}</section>}
      <section>
        {planned.length > 0 && past.length > 0 && <h2>Before today</h2>}
        {past.map((r) => <RecordRow key={r.id} record={r} />)}
        {!rows.length && <p className="note">{kind ? `No ${kind.plural.toLowerCase()} yet.` : "Nothing here yet. Start with any paper you have."}</p>}
      </section>
      {vaccines && <p className="note">SEEN keeps what was given. It does not say what is due. Ask the clinic.</p>}
      {person.canEdit && <AddLink href={`/app/add?person=${person.id}${kind ? `&type=${kind.value}` : ""}`}>{vaccines ? "Add a vaccination" : "Add a record"}</AddLink>}
    </>
  );
}
