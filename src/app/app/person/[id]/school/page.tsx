import { Back } from "@/components/ui";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate, nameWithAge, todayIso } from "@/lib/constants";
import { SchoolPage } from "./SchoolPage";

export const metadata = { title: "A page for school" };

export default async function School({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, displayName } = await requireFamily();
  const { person: p } = await getPerson(id);
  const [allergies, vaccines, meds] = await Promise.all([
    supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
    supabase.from("records").select("title, record_date, country").eq("person_id", id).eq("type", "vaccine").order("record_date", { ascending: false, nullsFirst: false }),
    supabase.from("medications").select("local_name, strength").eq("person_id", id).eq("is_current", true).order("created_at"),
  ]);
  if (allergies.error || vaccines.error || meds.error) throw new Error("Could not load the page for school");
  const say = (list: string[]) => list.join("\n") || "None written down";
  return (
    <>
      <Back href={`/app/person/${id}`} />
      <SchoolPage name={firstName(p.full_name)} title={nameWithAge(p.full_name, p.birth_date)}
        madeBy={`${displayName ? `Made by ${firstName(displayName)}` : "Made"} on ${formatDate(todayIso())}`}
        parts={[
          { label: "Allergies", text: say(allergies.data.map((a) => a.substance + (a.reaction ? ` (${a.reaction})` : ""))) },
          { label: "Vaccinations", text: say(vaccines.data.map((v) => [v.title, v.record_date && formatDate(v.record_date), v.country].filter(Boolean).join(", "))) },
          { label: "Daily medicines", text: say(meds.data.map((m) => [m.local_name, m.strength].filter(Boolean).join(", "))) },
          { label: "Who to call", text: [p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join("\n") || "None written down" },
        ]} />
    </>
  );
}
