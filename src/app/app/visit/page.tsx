import { redirect } from "next/navigation";
import { Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { DoctorSelect, SpecialtySelect } from "@/components/fields";
import { pickName, pickPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { clock, readVisitNotes, todayIso } from "@/lib/constants";
import { closedExtra } from "@/lib/plan";
import { saveVisit } from "../actions";

export const metadata = { title: "Prepare a visit" };

export default async function Visit({ searchParams }: { searchParams: Promise<{ person?: string; id?: string; doctor?: string; specialty?: string; part?: string; error?: string }> }) {
  const { person: asked, id, doctor, specialty, part, error } = await searchParams;
  const { supabase, user } = await requireFamily();
  const { person, people, me, isMe } = await pickPerson(asked, (p) => p.canEdit);
  if (!person) redirect("/app");
  const [{ data: doctors }, { data: visit }] = await Promise.all([
    supabase.from("doctors").select("id, name, specialty").order("name"),
    id ? supabase.from("records").select("*").eq("id", id).eq("person_id", person.id).eq("type", "visit").maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { data: reminder } = visit ? await supabase.from("reminders").select("minutes_before").eq("record_id", visit.id).eq("user_id", user.id).maybeSingle() : { data: null };
  const remind = (visit ? reminder?.minutes_before ?? [] : [1440, 120]) as number[];
  // With a list of people to choose from, the choice stays and saving gives the answer
  const oneOther = !isMe && (!!visit || people.length === 1);
  const canRemind = !!reminder || !oneOther || !(await closedExtra(person.id, "reminders_others"));
  const { reason, sideEffect, question, missing } = readVisitNotes(visit?.notes);
  return (
    <>
      <Back href={visit ? `/app/record/${visit.id}` : isMe ? "/app" : `/app/person/${person.id}`} />
      <Head title={isMe ? "Your visit" : `${firstName(person.full_name)}’s visit`} sub="A few short answers. Skip what you do not know." />
      <Message error={error} />
      <form action={saveVisit} className="stack">
        {people.length > 1 && !visit ? (
          <label className="field"><span>Who is it for?</span>
            <select name="person_id" defaultValue={person.id}>{people.map((p) => <option key={p.id} value={p.id}>{pickName(p, me)}</option>)}</select>
          </label>
        ) : <input type="hidden" name="person_id" value={person.id} />}
        {visit && <input type="hidden" name="id" value={visit.id} />}
        <DoctorSelect doctors={doctors ?? []} value={visit ? visit.doctor_id ?? doctors?.find((d) => d.name === visit.title)?.id : doctor} />
        <SpecialtySelect value={visit?.specialty ?? specialty} />
        {part && !visit && <input type="hidden" name="part" value={part} />}
        <div className="two">
          <label className="field"><span>When?</span><input type="date" name="record_date" required min={todayIso()} defaultValue={visit?.record_date ?? ""} /></label>
          <label className="field"><span>What time?</span><input type="time" name="visit_time" defaultValue={clock(visit?.visit_time) ?? ""} /></label>
        </div>
        {canRemind && <fieldset><legend>Remind me</legend>
          <div className="chips">{[[1440, "1 day before"], [120, "2 hours before"]].map(([m, l]) => <label key={m} className="chip"><input type="checkbox" name="remind" value={m} defaultChecked={remind.includes(m as number)} />{l}</label>)}</div>
        </fieldset>}
        <label className="field"><span>Why are you going?</span><textarea name="reason" defaultValue={reason} /></label>
        <label className="field"><span>What do you want to ask?</span><textarea name="question" defaultValue={question} /></label>
        <label className="field"><span>Did a medicine cause a problem?</span><textarea name="side_effect" defaultValue={sideEffect} placeholder="For example, stomach pain after iron tablets" /></label>
        <label className="field"><span>Is a paper missing?</span><textarea name="missing" defaultValue={missing} placeholder="For example, the 2024 ultrasound" /></label>
        <Submit>Make my page</Submit>
      </form>
    </>
  );
}
