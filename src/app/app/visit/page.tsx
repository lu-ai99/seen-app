import { redirect } from "next/navigation";
import { Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { DoctorSelect, SpecialtySelect } from "@/components/fields";
import { pickPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { readVisitNotes, todayIso } from "@/lib/constants";
import { saveVisit } from "../actions";

export const metadata = { title: "Prepare a visit" };

export default async function Visit({ searchParams }: { searchParams: Promise<{ person?: string; id?: string; doctor?: string; specialty?: string; error?: string }> }) {
  const { person: asked, id, doctor, specialty, error } = await searchParams;
  const { supabase, familyId, canEdit } = await requireFamily();
  if (!canEdit) redirect("/app");
  const { person, people, me, isMe } = await pickPerson(asked);
  if (!person) redirect("/app/people/new");
  const [{ data: doctors }, { data: visit }] = await Promise.all([
    supabase.from("doctors").select("id, name, specialty").eq("family_id", familyId).order("name"),
    id ? supabase.from("records").select("*").eq("id", id).eq("person_id", person.id).eq("type", "visit").maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { reason, sideEffect, question, missing } = readVisitNotes(visit?.notes);
  return (
    <>
      <Back href={visit ? `/app/record/${visit.id}` : isMe ? "/app" : `/app/person/${person.id}`} />
      <Head title={isMe ? "Your visit" : `${firstName(person.full_name)}’s visit`} sub="A few short answers. Skip what you do not know." />
      <Message error={error} />
      <form action={saveVisit} className="stack">
        {people.length > 1 && !visit ? (
          <label className="field"><span>Who is it for?</span>
            <select name="person_id" defaultValue={person.id}>{people.map((p) => <option key={p.id} value={p.id}>{p.id === me?.id ? "Me" : p.full_name}</option>)}</select>
          </label>
        ) : <input type="hidden" name="person_id" value={person.id} />}
        {visit && <input type="hidden" name="id" value={visit.id} />}
        <DoctorSelect doctors={doctors ?? []} value={visit?.doctor_id ?? doctor} />
        <SpecialtySelect value={visit?.specialty ?? specialty} />
        <label className="field"><span>When?</span><input type="date" name="record_date" required min={todayIso()} defaultValue={visit?.record_date ?? ""} /></label>
        <label className="field"><span>Why are you going?</span><textarea name="reason" defaultValue={reason} /></label>
        <label className="field"><span>What do you want to ask?</span><textarea name="question" defaultValue={question} /></label>
        <label className="field"><span>Did a medicine cause a problem?</span><textarea name="side_effect" defaultValue={sideEffect} placeholder="For example, stomach pain after iron tablets" /></label>
        <label className="field"><span>Is a paper missing?</span><textarea name="missing" defaultValue={missing} placeholder="For example, the 2024 ultrasound" /></label>
        <Submit>Make my page</Submit>
      </form>
    </>
  );
}
