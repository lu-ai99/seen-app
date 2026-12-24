import Link from "next/link";
import { Back, Fact, Head } from "@/components/ui";
import { PrintButton } from "@/components/buttons";
import { SaveOnPhone } from "@/components/SaveOnPhone";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { TripDetails } from "./TripDetails";
import { formatDate, isPrivate, nameWithAge, todayIso } from "@/lib/constants";

export const metadata = { title: "Take it with you" };

export default async function Travel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireFamily();
  const { person: p, isMe, canEdit } = await getPerson(id);
  const [conditions, allergies, meds, recs] = await Promise.all([
    supabase.from("conditions").select("name, since, part").eq("person_id", id).order("created_at"),
    supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("local_name, generic_name, strength, part").eq("person_id", id).eq("is_current", true).order("created_at"),
    supabase.from("records").select("type, title, record_date, country, notes, specialty, part").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false }),
  ]);
  if (conditions.error || allergies.error || meds.error || recs.error) throw new Error("Could not load the travel page");
  const today = todayIso();
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  const records = recs.data.filter((r) => !isPrivate(r));
  const line = (r: (typeof records)[number]) => [r.title, r.record_date && formatDate(r.record_date), r.country].filter(Boolean).join(", ") + (r.notes && r.type !== "vaccine" ? `: ${r.notes}` : "");
  const say = (list: string[]) => (list.length ? list.join("\n") : "Not recorded");
  return (
    <>
      <Back href={isMe ? "/app" : `/app/person/${id}`} />
      <Head title="Take it with you" sub={`${nameWithAge(p.full_name, p.birth_date)}. A health record for another country.`} />
      <TripDetails />
      <div className="stack tight">
        <Fact label="Allergies" tone="midnight" big>{say(allergies.data.map((a) => a.substance + (a.reaction ? ` (${a.reaction})` : "")))}</Fact>
        <Fact label="Medicines" tone="tint">{say(meds.data.filter((m) => !isPrivate(m)).map((m) => [m.local_name, m.strength, m.generic_name && `also called ${m.generic_name}`].filter(Boolean).join(", ")))}</Fact>
        <Fact label="Vaccinations">{say(records.filter((r) => r.type === "vaccine").map(line))}</Fact>
        <Fact label="Conditions and operations">{say([...conditions.data.filter((c) => !isPrivate(c)).map((c) => c.name + (c.since ? `, since ${c.since}` : "")), ...records.filter((r) => r.type === "surgery").map(line)])}</Fact>
        <Fact label="Tests and scans, last 12 months">{say(records.filter((r) => ["lab", "imaging"].includes(r.type) && r.record_date && r.record_date >= yearAgo).map(line))}</Fact>
        {(p.emergency_contact_name || p.emergency_contact_phone) && <Fact label="Call">{[p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join("\n")}</Fact>}
      </div>
      <p className="note no-print">Papers stay in their original language for now. Once saved, this page opens without internet.</p>
      <div className="stack no-print">
        <SaveOnPhone title={`${firstName(p.full_name)}’s travel page`} />
        <PrintButton />
        {canEdit && <Link className="btn outline" href={`/app/person/${id}/share?kind=emergency`}>Share my emergency card</Link>}
      </div>
    </>
  );
}
