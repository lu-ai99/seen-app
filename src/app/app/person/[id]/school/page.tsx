import { Back, Message } from "@/components/ui";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { schoolLines } from "@/components/SchoolFacts";
import { LINK_SECTIONS, formatDate, nameWithAge, todayIso } from "@/lib/constants";
import { SchoolPage } from "./SchoolPage";

export const metadata = { title: "A page for school" };

export default async function School({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const { supabase, displayName } = await requireFamily();
  const { person: p, canEdit } = await getPerson(id);
  const [allergies, vaccines, meds, support] = await Promise.all([
    supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
    supabase.from("records").select("type, title, record_date, country").eq("person_id", id).eq("type", "vaccine").is("part", null).order("record_date", { ascending: false, nullsFirst: false }),
    supabase.from("medications").select("local_name, strength").eq("person_id", id).eq("is_current", true).is("part", null).order("created_at"),
    supabase.from("health_entries").select("area, title, detail").eq("person_id", id).eq("part", "support").order("created_at"),
  ]);
  if (allergies.error || vaccines.error || meds.error || support.error) throw new Error("Could not load the page for school");
  const lines = schoolLines({ person: p, allergies: allergies.data, medications: meds.data, records: vaccines.data, support: support.data });
  return (
    <>
      <Back href={`/app/person/${id}`} />
      <Message error={error} />
      <SchoolPage name={firstName(p.full_name)} title={nameWithAge(p.full_name, p.birth_date)}
        madeBy={`${displayName ? `Made by ${firstName(displayName)}` : "Made"} on ${formatDate(todayIso())}`}
        parts={LINK_SECTIONS.school.filter((s) => s.key !== "support" || lines.support).map(({ key, label }) => ({ key, label, text: lines[key] || "None written down" }))}
        personId={id} canShare={canEdit} />
    </>
  );
}
