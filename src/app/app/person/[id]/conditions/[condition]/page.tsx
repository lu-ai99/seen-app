import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronRight } from "lucide-react";
import { Back, Fact, Head, Message, RecordRow } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { ExtraClosed } from "@/components/ExtraClosed";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { MAX_PICKED, formatDate, isPlanned, partLabel, specialtyName, typeLabel } from "@/lib/constants";
import { closedExtra } from "@/lib/plan";
import { asPrinted, byTest, type LabValue } from "@/lib/results";
import { saveConditionItems } from "../../../../results-actions";

export const metadata = { title: "Condition" };

function Pick({ name, value, on, title, sub }: { name: string; value: string; on: boolean; title: string; sub?: string }) {
  return <label className="pick"><span><strong>{title}</strong>{sub && <><br /><span className="small muted">{sub}</span></>}</span><input type="checkbox" name={name} value={value} defaultChecked={on} /><Check aria-hidden /></label>;
}

export default async function Condition({ params, searchParams }: { params: Promise<{ id: string; condition: string }>; searchParams: Promise<{ edit?: string; saved?: string; error?: string }> }) {
  const { id, condition: cid } = await params;
  const { edit, saved, error } = await searchParams;
  const { supabase, familyId } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  const [condition, items, records, medicines, values, doctors] = await Promise.all([
    supabase.from("conditions").select("id, name, since, part").eq("id", cid).eq("person_id", id).maybeSingle(),
    supabase.from("condition_items").select("record_id, medication_id, test_name").eq("condition_id", cid),
    supabase.from("records").select("id, type, title, record_date, country, specialty, doctor_id, provider").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false }),
    supabase.from("medications").select("id, local_name, strength, is_current").eq("person_id", id).order("is_current", { ascending: false }).order("created_at"),
    supabase.from("lab_values").select("id, name, printed, value, unit, printed_range, measured_on, record_id, part").eq("person_id", id),
    supabase.from("doctors").select("id, name, specialty").eq("family_id", familyId),
  ]);
  if (condition.error || items.error || records.error || medicines.error || values.error || doctors.error) throw new Error("Could not load this condition");
  if (!condition.data) notFound();
  const c = condition.data, page = `/app/person/${id}/conditions/${cid}`;
  const kept = new Set(items.data.map((i) => i.record_id ?? i.medication_id ?? `test ${i.test_name?.toLowerCase()}`));
  const tests = byTest(values.data as LabValue[]);
  const isKept = (t: LabValue[]) => kept.has(`test ${t[0].name.trim().toLowerCase()}`);
  const closed = canEdit ? await closedExtra(id, "long_condition") : null;

  if (edit && canEdit) {
    // On a plan without this, things can be taken off but not added
    const offer = (on: boolean) => on || !closed;
    const papers = records.data.filter((r) => offer(kept.has(r.id))), pills = medicines.data.filter((m) => offer(kept.has(m.id))), numbers = tests.filter((t) => offer(isKept(t)));
    return (
      <>
        <Back href={page} />
        <Head title={`What belongs to ${c.name}?`} sub="Tick what you want to see together. Nothing is moved or copied." />
        <Message error={error} />
        <form action={saveConditionItems} className="stack">
          <input type="hidden" name="person_id" value={id} /><input type="hidden" name="condition_id" value={cid} />
          {pills.length > 0 && <fieldset><legend>Medicines</legend><div className="stack tight">{pills.map((m) => <Pick key={m.id} name="medicine" value={m.id} on={kept.has(m.id)} title={m.local_name} sub={[m.strength, !m.is_current && "not taken now"].filter(Boolean).join(", ")} />)}</div></fieldset>}
          {numbers.length > 0 && <fieldset><legend>Results over time</legend><div className="stack tight">{numbers.map((t) => <Pick key={t[0].id} name="test" value={t[0].name.trim()} on={isKept(t)} title={t[0].name} />)}</div></fieldset>}
          {papers.length > 0 && <fieldset><legend>Visits and papers</legend><div className="stack tight">{papers.map((r) => <Pick key={r.id} name="record" value={r.id} on={kept.has(r.id)} title={r.title} sub={[typeLabel(r.type), formatDate(r.record_date), specialtyName(r.specialty)].filter(Boolean).join(", ")} />)}</div></fieldset>}
          {papers.length + pills.length + numbers.length ? <Submit>Save</Submit> : <p className="note">There is nothing to choose yet. Add a paper or a medicine first.</p>}
        </form>
      </>
    );
  }

  const mine = records.data.filter((r) => kept.has(r.id));
  const planned = mine.filter((r) => isPlanned(r)).reverse(), past = mine.filter((r) => !isPlanned(r));
  const pills = medicines.data.filter((m) => kept.has(m.id)), numbers = tests.filter(isKept);
  const seen = [...new Set(mine.flatMap((r) => {
    const d = doctors.data.find((x) => x.id === r.doctor_id);
    const who = [d?.name ?? (r.type === "visit" ? r.provider : null), specialtyName(d?.specialty ?? r.specialty)].filter(Boolean).join(", ");
    return who ? [who] : [];
  }))];
  const say = (current: boolean) => pills.filter((m) => m.is_current === current).map((m) => [m.local_name, m.strength].filter(Boolean).join(", ")).join("\n");
  return (
    <>
      <Back href={`/app/person/${id}/conditions`} />
      <Head title={c.name} sub={[!isMe && person.full_name, c.since && `Since ${c.since}`, canEdit && c.part && `Private: ${partLabel(c.part)}`].filter(Boolean).join(", ") || "Everything in one place"} />
      <Message error={error} saved={saved && "Saved."} />
      {(seen.length > 0 || pills.length > 0) && (
        <div className="stack tight">
          {seen.length > 0 && <Fact label="Doctors" tone="midnight">{seen.join("\n")}</Fact>}
          {say(true) && <Fact label="Medicines now" tone="tint">{say(true)}</Fact>}
          {say(false) && <Fact label="Medicines before">{say(false)}</Fact>}
        </div>
      )}
      {numbers.length > 0 && (
        <section><h2>Results</h2>
          {numbers.map((t) => (
            <Link key={t[0].id} href={`/app/person/${id}/results?test=${encodeURIComponent(t[0].name)}`} className="record-row">
              <span className="row-text"><strong>{t[0].name}</strong><span>{asPrinted(t[0])}, {formatDate(t[0].measured_on)}{t.length > 1 ? `, ${t.length} results` : ""}</span></span><ChevronRight className="arrow" aria-hidden />
            </Link>
          ))}
        </section>
      )}
      {planned.length > 0 && <section><h2>Coming up</h2>{planned.map((r) => <RecordRow key={r.id} record={r} note="Planned" />)}</section>}
      {past.length > 0 && <section><h2>Visits and papers</h2>{past.map((r) => <RecordRow key={r.id} record={r} />)}</section>}
      {!kept.size && !closed && <p className="note">{canEdit ? `Choose the papers, medicines and results that belong to ${c.name}. They can be from any doctor, in any country.` : "Nothing is kept with it yet."}</p>}
      {closed && <ExtraClosed why={closed} extra="long_condition" comes="Long-term conditions come" name={firstName(person.full_name)}>{kept.size ? "What is already here stays. You can read it and take things off." : "The condition itself stays on your profile and your emergency card on every plan."}</ExtraClosed>}
      {canEdit && (
        <div className="stack">
          {(!closed || kept.size > 0) && <Link className={kept.size ? "btn outline" : "btn"} href={`${page}?edit=1`}>{closed ? "Take something off" : kept.size ? "Change what is here" : "Choose what belongs here"}</Link>}
          {past.length > 0 && <Link className="btn" href={`/app/person/${id}/specialty?${new URLSearchParams(past.slice(0, MAX_PICKED).map((r) => ["r", r.id]))}`}>Make a page for a doctor</Link>}
        </div>
      )}
    </>
  );
}
