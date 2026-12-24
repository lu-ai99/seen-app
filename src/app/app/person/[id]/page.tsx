import Link from "next/link";
import { redirect } from "next/navigation";
import { Apple, AlarmClock, Baby, Backpack, BriefcaseMedical, CalendarPlus, CircleUser, FileText, NotebookPen, Puzzle, ChartLine, Layers, Stethoscope, HandHeart, Ruler, Share, Syringe } from "lucide-react";
import { AddLink, Back, Fact, Head, Message, RecordRow, Tile } from "@/components/ui";
import { getPerson, isChild, requireFamily, saysMe } from "@/lib/family";
import { firstName } from "@/lib/names";
import { ageLabel, formatDate, isPlanned, pregnancyProgress } from "@/lib/constants";

export const metadata = { title: "Record" };

export default async function PersonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const { saved, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  if (isMe) redirect("/app/me");
  if (person.access === "card" && !person.seesHistory) redirect(`/app/person/${id}/emergency`);
  const child = isChild(person);
  /** Everything, or only the card, the page and the parts that were switched on. */
  const full = canEdit || person.access === "everything" || person.access === "helper";
  const page = full || person.access === "page";
  const name = firstName(person.full_name);

  const [allergies, meds, records, growth, pregnancies, support, notes] = await Promise.all([
    supabase.from("allergies").select("substance").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("local_name").eq("person_id", id).eq("is_current", true).order("created_at"),
    supabase.from("records").select("id, type, title, record_date, country").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false }),
    supabase.from("growth_measurements").select("weight_kg, height_cm").eq("person_id", id).order("measured_on", { ascending: false }).limit(1),
    supabase.from("pregnancies").select("id, due_date, status").eq("person_id", id).order("created_at", { ascending: false }),
    supabase.from("health_entries").select("id", { count: "exact", head: true }).eq("person_id", id).eq("part", "support"),
    supabase.from("care_notes").select("id", { count: "exact", head: true }).eq("person_id", id),
  ]);
  if (allergies.error || meds.error || records.error || growth.error || pregnancies.error) throw new Error("Could not load this record");
  const all = records.data ?? [];
  const vaccines = all.filter((r) => r.type === "vaccine").length;
  const g = growth.data?.[0];
  const active = pregnancies.data?.find((p) => p.status === "active");
  const say = (list: string[]) => (list.length ? list.join("\n") : "None written down");

  return (
    <>
      <Back href="/app" />
      <Head title={person.full_name} sub={[person.from, !saysMe(person) && person.relationship, ageLabel(person.birth_date), person.birth_date && `born ${formatDate(person.birth_date)}`, person.home_country].filter(Boolean).join(", ")} />
      <Message error={error} saved={saved && `${name}’s record is ready.`} />
      <div className="stack tight">
        <Fact label="Allergies" tone="midnight">{say(allergies.data!.map((a) => a.substance))}</Fact>
        <Fact label="Current medicines" tone="tint">{say(meds.data!.map((m) => m.local_name))}</Fact>
      </div>
      <div className="tiles">
        {active && <Tile href={`/app/person/${id}/pregnancy?id=${active.id}`} wide tone="lilac" icon={Baby} title="Pregnancy" sub={`${pregnancyProgress(active.due_date).weeksText}, due ${formatDate(active.due_date)}`} />}
        {child && full && <Tile href={`/app/person/${id}/growth`} tone="teal" icon={Ruler} title="Growth" sub={g ? [g.weight_kg && `${g.weight_kg} kg`, g.height_cm && `${g.height_cm} cm`].filter(Boolean).join(", ") : "Nothing yet"} />}
        {full && <Tile href={`/app/history?person=${id}&type=vaccine`} tone="lime" icon={Syringe} title="Vaccines" sub={vaccines ? `${vaccines} kept` : "Nothing yet"} wide={!child} />}
        {full && <Tile href={`/app/person/${id}/profile`} icon={CircleUser} title="Profile" sub="Photo, details and allergies" />}
        {page && <Tile href={`/app/person/${id}/summary`} icon={FileText} title="Page for a doctor" sub="One clear page" wide={!full} />}
        {full && <Tile href={`/app/person/${id}/results`} tone="tint" icon={ChartLine} title="Results over time" sub="Numbers from lab papers" />}
        {full && <Tile href={`/app/person/${id}/conditions`} icon={Layers} title="Long-term conditions" sub="Each one in one place" />}
        {canEdit && <Tile href={`/app/person/${id}/specialty`} wide icon={Stethoscope} title="Page for one specialty" sub="Only the papers you pick" />}
        {(canEdit || person.access === "helper" || !!notes.count) && <Tile href={`/app/person/${id}/notes`} tone="lilac" icon={NotebookPen} title="Notes" sub="Medicines and what happened" wide={!canEdit} />}
        {full && canEdit && <Tile href={`/app/person/${id}/reminders`} icon={AlarmClock} title="Reminders" sub="Medicine times" />}
        {child && full && <Tile href={`/app/person/${id}/care/food`} tone="lime" icon={Apple} title="Food" sub="Feeding and reactions" />}
        {child && full && (canEdit || !!support.count) && <Tile href={`/app/person/${id}/care/support`} tone="tint" icon={Puzzle} title="Support plan" sub={support.count ? "What helps, goals and therapies" : "If they need extra help"} />}
        {child && full && <Tile href={`/app/person/${id}/school`} tone="tint" icon={Backpack} title="Page for school" sub="Or for a nursery" wide={!canEdit} />}
        {child && canEdit && <Tile href={`/app/visit?person=${id}`} icon={CalendarPlus} title="Prepare a visit" sub="Questions for the doctor" />}
        {canEdit && <Tile href={`/app/person/${id}/share`} wide tone="midnight" icon={Share} title="Share with a doctor" sub="One link, for as long as you choose" />}
        {canEdit && <Tile href={`/app/person/${id}/helper`} wide icon={HandHeart} title="A helper" sub="A grandparent, nanny or someone you trust" />}
      </div>
      {(full || all.length > 0) && <section>
        <h2>{name}’s history</h2>
        {all.slice(0, 5).map((r) => <RecordRow key={r.id} record={r} note={isPlanned(r) ? "Planned" : undefined} />)}
        {!all.length && <p className="muted">No papers yet.</p>}
        {all.length > 5 && <Link className="link" href={`/app/history?person=${id}`}>See all {all.length}</Link>}
      </section>}
      {!canEdit && <p className="small muted">{person.access === "helper" ? "Shared with you to read. You can only add notes." : "Shared with you to read. You cannot change it."}</p>}
      {canEdit && (
        <div className="stack">
          <AddLink href={`/app/add?person=${id}`}>Add a paper for {name}</AddLink>
          {!child && <Link className="btn outline" href={`/app/visit?person=${id}`}>Prepare a visit</Link>}
          {!child && !active && person.sex !== "male" && <Link className="link" href={`/app/person/${id}/pregnancy/new`}>{name} is expecting a baby</Link>}
        </div>
      )}
      <Tile href={`/app/person/${id}/emergency`} wide tone="red" icon={BriefcaseMedical} title="Emergency card" sub="Allergies and medicines first" />
    </>
  );
}
