import Link from "next/link";
import { ChevronRight, X } from "lucide-react";
import { AddLink, Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { Chart } from "@/components/Chart";
import { ExtraClosed } from "@/components/ExtraClosed";
import { PrivateSelect } from "@/components/fields";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate, partLabel, todayIso } from "@/lib/constants";
import { closedExtra } from "@/lib/plan";
import { TESTS, UNITS, asPrinted, byTest, convert, round, sameName, sameUnit, unitsFor, type LabValue } from "@/lib/results";
import { addResult, removeResult } from "../../../results-actions";

export const metadata = { title: "Results over time" };

type Query = { test?: string; unit?: string; add?: string; record?: string; name?: string; printed?: string; printed_range?: string; measured_on?: string; saved?: string; removed?: string; error?: string };

export default async function Results({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  const q = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  const page = `/app/person/${id}/results`;
  const { data, error: loadError } = await supabase.from("lab_values").select("id, name, printed, value, unit, printed_range, measured_on, record_id, part").eq("person_id", id).order("created_at", { ascending: false });
  if (loadError) throw new Error("Could not load the results");
  const tests = byTest((data as LabValue[]).map((v) => ({ ...v, value: v.value === null ? null : Number(v.value) })));
  const closed = canEdit ? await closedExtra(id, "results_over_time") : null;
  const closedNote = closed && (
    <ExtraClosed why={closed} extra="results_over_time" comes="Results over time come" name={firstName(person.full_name)} from={person.from}>
      {tests.length ? "Everything already written stays here. You can read it and delete it." : "Your lab papers stay in your history on every plan."}
    </ExtraClosed>
  );

  if (q.add && canEdit && !closed) {
    const { data: paper } = q.record ? await supabase.from("records").select("id, title, record_date").eq("id", q.record).eq("person_id", id).maybeSingle() : { data: null };
    return (
      <>
        <Back href={paper ? `/app/record/${paper.id}` : page} />
        <Head title="Write down a result" sub={paper ? `From ${paper.title}. Copy it exactly as printed.` : "Copy it exactly as it is on the paper."} />
        <Message error={q.error} saved={q.saved && "Saved. Write the next one, or go back when you are done."} />
        <form action={addResult} className="stack">
          <input type="hidden" name="person_id" value={id} />{paper && <input type="hidden" name="record_id" value={paper.id} />}
          <label className="field"><span>Which test?</span><input name="name" required maxLength={100} list="tests" autoComplete="off" defaultValue={q.name} placeholder="For example, Ferritin" /></label>
          <datalist id="tests">{[...new Set([...tests.map((t) => t[0].name), ...TESTS.map((t) => t.name)])].map((t) => <option key={t} value={t} />)}</datalist>
          <div className="two">
            <label className="field"><span>Number</span><input name="printed" required maxLength={40} autoComplete="off" defaultValue={q.printed} placeholder="12.5" /></label>
            <label className="field"><span>Unit</span><input name="unit" maxLength={40} list="units" autoComplete="off" autoCapitalize="none" defaultValue={q.unit} placeholder="ng/mL" /></label>
          </div>
          <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          <label className="field"><span>Range on the paper, if there is one</span><input name="printed_range" maxLength={80} autoComplete="off" defaultValue={q.printed_range} placeholder="15 to 150" /></label>
          <label className="field"><span>Date on the paper</span><input type="date" name="measured_on" required max={todayIso()} defaultValue={q.measured_on ?? paper?.record_date ?? ""} /></label>
          <PrivateSelect />
          {paper && <p className="small muted">If the paper is private, its numbers are private too.</p>}
          <Submit>Save</Submit>
          {paper && <button className="btn outline" name="another" value="1">Save and write another</button>}
        </form>
      </>
    );
  }

  const chosen = q.test ? tests.find((t) => sameName(t[0].name, q.test!)) : undefined;
  if (chosen) {
    const name = chosen[0].name;
    const units = unitsFor(name, chosen.map((v) => v.unit));
    const unit = units.find((u) => sameUnit(u, q.unit)) ?? chosen.find((v) => v.unit)?.unit ?? null;
    const shown = chosen.map((v) => ({ ...v, now: v.value === null ? null : convert(name, v.value, v.unit, unit), same: sameUnit(v.unit, unit) }));
    const points = [...shown].reverse().flatMap((v) => (v.now === null ? [] : [{ day: v.measured_on, value: v.same ? v.now : Number(round(v.now)) }]));
    const left = shown.filter((v) => v.now === null).length, sums = shown.some((v) => v.now !== null && !v.same);
    return (
      <>
        <Back href={page} />
        <Head title={name} sub={isMe ? "What was printed, and when." : `${firstName(person.full_name)}’s results. What was printed, and when.`} />
        <Message error={q.error} saved={q.saved ? "Saved." : q.removed && "Removed."} />
        {units.length > 1 && <nav className="chips" aria-label="Unit">{units.map((u) => <Link key={u} className="chip" scroll={false} href={`${page}?test=${encodeURIComponent(name)}&unit=${encodeURIComponent(u)}`} aria-current={sameUnit(u, unit) ? "true" : undefined}>{u}</Link>)}</nav>}
        {new Set(points.map((p) => p.day)).size > 1 && <Chart points={points} unit={unit ?? ""} label={name} />}
        {left > 0 && points.length > 0 && <p className="small muted">{left === 1 ? "1 result is" : `${left} results are`} only in the list, because {left === 1 ? "it has" : "they have"} another unit or no plain number.</p>}
        <section>
          {shown.map((v) => (
            <div key={v.id} className="line">
              <span>
                <strong>{asPrinted(v)}</strong>{v.now !== null && !v.same && <span className="muted"> (about {round(v.now)} {unit})</span>}<br />
                <span className="small muted">{[formatDate(v.measured_on), v.printed_range && `range on the paper: ${v.printed_range}`, canEdit && v.part && `private: ${partLabel(v.part)}`].filter(Boolean).join(", ")}</span>
                {v.record_id && <><br /><Link className="link" href={`/app/record/${v.record_id}`}>Open the paper</Link></>}
              </span>
              {canEdit && (
                <details>
                  <summary className="link icon-only" aria-label={`Remove ${asPrinted(v)}, ${formatDate(v.measured_on)}`}><X aria-hidden /></summary>
                  <form action={removeResult}>
                    <input type="hidden" name="id" value={v.id} /><input type="hidden" name="person_id" value={id} /><input type="hidden" name="test" value={name} />{chosen.length === 1 && <input type="hidden" name="last" value="1" />}
                    <button className="link">Remove it</button>
                  </form>
                </details>
              )}
            </div>
          ))}
        </section>
        {sums && <p className="note">“About” means SEEN worked it out from the printed number, to compare two papers. Show your doctor the printed one.</p>}
        <p className="small muted">SEEN shows the numbers. It does not say if they are high, low or normal. Labs differ, so ask your doctor.</p>
        {closedNote || (canEdit && <AddLink href={`${page}?add=1&name=${encodeURIComponent(name)}${chosen[0].unit ? `&unit=${encodeURIComponent(chosen[0].unit)}` : ""}`}>Add another {name} result</AddLink>)}
      </>
    );
  }

  return (
    <>
      <Back href={isMe ? "/app/me" : `/app/person/${id}`} />
      <Head title="Results over time" sub={isMe ? "Copy a number from a paper, and see how it changes." : `${firstName(person.full_name)}’s numbers, copied from papers.`} />
      <Message error={q.error} saved={q.saved ? "Saved." : q.removed && "Removed."} />
      <section>
        {tests.map((t) => (
          <Link key={t[0].id} href={`${page}?test=${encodeURIComponent(t[0].name)}`} className="record-row">
            <span className="row-text"><strong>{t[0].name}</strong><span>{[asPrinted(t[0]), formatDate(t[0].measured_on), t.length > 1 && `${t.length} results`].filter(Boolean).join(", ")}</span></span>
            <ChevronRight className="arrow" aria-hidden />
          </Link>
        ))}
        {!tests.length && !closed && <p className="note">Nothing yet.{canEdit && " Take one lab paper and start with the test you want to follow."}</p>}
      </section>
      {closedNote || (canEdit && <AddLink href={`${page}?add=1`}>Write down a result</AddLink>)}
      <p className="small muted">SEEN shows the numbers. It does not say if they are high, low or normal.</p>
    </>
  );
}
