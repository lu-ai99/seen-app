import Link from "next/link";
import { redirect } from "next/navigation";
import { Check } from "lucide-react";
import { AddLink, Back, Head, Message } from "@/components/ui";
import { PrintButton, Submit } from "@/components/buttons";
import { DayChips, SpecialtySelect } from "@/components/fields";
import { DoctorPage } from "@/components/DoctorPage";
import { ExtraClosed } from "@/components/ExtraClosed";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { MAX_PICKED, SPECIALTIES, formatDate, isPrivate, partLabel, specialtyName, todayIso, typeLabel } from "@/lib/constants";
import { closedExtra } from "@/lib/plan";
import { createShareLink } from "../../../actions";

export const metadata = { title: "Page for one specialty" };

type Query = { s?: string; r?: string | string[]; ready?: string; show?: string; nocond?: string; error?: string };

export default async function SpecialtyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  const { s, r, ready, show, nocond, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  if (!canEdit) redirect(`/app/person/${id}/summary`);
  const here = `/app/person/${id}/specialty`, name = firstName(person.full_name);
  const closed = await closedExtra(id, "specialty_page");
  if (closed) {
    return (
      <>
        <Back href={isMe ? "/app/doctors" : `/app/person/${id}`} />
        <Head title="Page for one specialty" sub="Only the papers you pick, on one clear page." />
        <ExtraClosed why={closed} extra="specialty_page" comes="A page for one specialty comes" name={name} from={person.from}>The full page for a doctor stays open on every plan.</ExtraClosed>
        <Link className="btn outline" href={`/app/person/${id}/summary`}>Open the full page</Link>
      </>
    );
  }
  const { data: records, error: loadError } = await supabase.from("records").select("id, type, title, record_date, country, provider, notes, specialty, part, pregnancy_id").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false });
  if (loadError) throw new Error("Could not load the papers");
  const kind = SPECIALTIES.find((x) => x === s) ?? null;
  const asked = [r ?? []].flat();
  const picked = records.filter((x) => asked.includes(x.id)).slice(0, MAX_PICKED);
  const query = (more: Record<string, string>) => `${here}?${new URLSearchParams([...(kind ? [["s", kind]] : []), ...picked.map((x) => ["r", x.id]), ...(nocond ? [["nocond", "1"]] : []), ...Object.entries(more)])}`;

  if (ready && picked.length) {
    const [allergies, medications, conditions] = await Promise.all([
      supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
      supabase.from("medications").select("local_name, generic_name, strength, country, part").eq("person_id", id).eq("is_current", true).order("created_at"),
      supabase.from("conditions").select("name, since, part").eq("person_id", id).order("created_at"),
    ]);
    if (allergies.error || medications.error || conditions.error) throw new Error("Could not load the page");
    // Only papers were picked by name, so a private medicine or condition stays off. The link does the same.
    const left = [...medications.data, ...(nocond ? [] : conditions.data)].filter(isPrivate).length;
    const page = <DoctorPage preparedOn={todayIso()} pickedFor={kind ?? ""} includePrivate
      data={{ person, allergies: allergies.data, medications: medications.data.filter((m) => !isPrivate(m)), conditions: nocond ? [] : conditions.data.filter((c) => !isPrivate(c)), records: picked }} />;
    if (show) return <>{page}<Link className="btn outline no-print" href={query({ ready: "1" })}>Close</Link></>;
    return (
      <>
        <Back href={query({})} />
        <Message error={error} />
        {page}
        {left > 0 && <p className="note no-print">{left === 1 ? "1 private medicine or condition is" : `${left} private medicines or conditions are`} not on this page. Tell the doctor yourself if it matters.</p>}
        <div className="stack no-print">
          <Link className="btn" href={query({ ready: "1", show: "1" })}>Show the doctor</Link>
          <PrintButton />
          <details open={!!error}>
            <summary className="btn outline">Send a link</summary>
            <form action={createShareLink} className="stack">
              <input type="hidden" name="person_id" value={id} /><input type="hidden" name="kind" value="summary" />
              {picked.map((x) => <input key={x.id} type="hidden" name="paper" value={x.id} />)}
              {kind && <input type="hidden" name="specialty" value={kind} />}{nocond && <input type="hidden" name="nocond" value="1" />}
              <p className="small muted">The link shows this page and nothing else. They can read it, not change it.</p>
              <DayChips value={1} />
              <Submit busy="Making it">Make the link</Submit>
            </form>
          </details>
        </div>
      </>
    );
  }

  const theirs = [...new Set(records.map((x) => specialtyName(x.specialty)).filter((x): x is string => !!x && SPECIALTIES.includes(x)))];
  // A paper with a private mark is never ticked for someone. One from this very kind of doctor is.
  const ticked = (x: (typeof records)[number]) => (r ? asked.includes(x.id) : !!kind && specialtyName(x.specialty) === kind && !x.part && !x.pregnancy_id);
  return (
    <>
      <Back href={isMe ? "/app/doctors" : `/app/person/${id}`} />
      <Head title="Page for one specialty" sub={isMe ? "Pick the papers this doctor needs. The rest stays with you." : `Pick the papers of ${name} that this doctor needs.`} />
      <Message error={error ?? (ready ? "Pick at least one paper." : undefined)} />
      {theirs.length > 0 && <nav className="chips" aria-label="Kind of doctor">{theirs.map((t) => <Link key={t} className="chip" href={`${here}?s=${encodeURIComponent(t)}`} aria-current={t === kind ? "true" : undefined}>{t}</Link>)}</nav>}
      {records.length ? (
        <form key={`${kind} ${asked.join()}`} method="get" action={here} className="stack">
          <input type="hidden" name="ready" value="1" />
          <SpecialtySelect value={kind} name="s" />
          <fieldset><legend>Papers</legend>
            <div className="stack tight">
              {records.map((x) => (
                <label key={x.id} className="pick">
                  <span><strong>{x.title}</strong><br /><span className="small muted">{[typeLabel(x.type), formatDate(x.record_date), specialtyName(x.specialty), x.part ? `private: ${partLabel(x.part)}` : isPrivate(x) && "private: Mental health", x.pregnancy_id && "pregnancy"].filter(Boolean).join(", ")}</span></span>
                  <input type="checkbox" name="r" value={x.id} defaultChecked={ticked(x)} /><Check aria-hidden />
                </label>
              ))}
            </div>
          </fieldset>
          <label className="tick"><input type="checkbox" name="nocond" value="1" defaultChecked={!!nocond} /><span>Leave my list of conditions off</span></label>
          <p className="small muted">Allergies and current medicines are always on the page, because any doctor needs them. Up to {MAX_PICKED} papers.</p>
          <button className="btn">Make the page</button>
        </form>
      ) : <><p className="note">There are no papers to pick from yet.</p><AddLink href={`/app/add?person=${id}`}>Add a paper</AddLink></>}
    </>
  );
}
