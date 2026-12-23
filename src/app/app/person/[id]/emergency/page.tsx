import Link from "next/link";
import { Back } from "@/components/ui";
import { EmergencyCard } from "@/components/EmergencyCard";
import { PrintButton } from "@/components/buttons";
import { getPerson, requireFamily } from "@/lib/family";

export const metadata = { title: "Emergency card" };

export default async function EmergencyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ preg?: string }> }) {
  const { id } = await params;
  const { preg } = await searchParams;
  const { supabase, canEdit } = await requireFamily();
  const { person, isMe } = await getPerson(id);
  const [conditions, allergies, medications, pregnancy] = await Promise.all([
    supabase.from("conditions").select("name").eq("person_id", id).order("created_at"),
    supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("local_name, strength").eq("person_id", id).eq("is_current", true).order("created_at"),
    supabase.from("pregnancies").select("due_date").eq("person_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1),
  ]);
  if (conditions.error || allergies.error || medications.error || pregnancy.error) throw new Error("Could not load the emergency card");
  const due = pregnancy.data[0]?.due_date as string | undefined;
  const page = `/app/person/${id}/emergency`;
  return (
    <>
      <Back white href={isMe ? "/app" : `/app/person/${id}`} />
      <EmergencyCard pregnancyDue={preg ? due : null}
        data={{ person, conditions: conditions.data as Record<string, string | null>[], allergies: allergies.data, medications: medications.data }}>
        <div className="stack no-print">
          {due && <Link className="btn outline" href={preg ? page : `${page}?preg=1`}>{preg ? "Take the pregnancy off this card" : isMe ? "Show my pregnancy on this card" : "Show the pregnancy on this card"}</Link>}
          <div className={canEdit ? "two" : undefined}>
            {canEdit && <Link className="btn outline" href={`/app/person/${id}/share?kind=emergency`}>Share this card</Link>}
            <PrintButton />
          </div>
          {canEdit && <Link className="btn outline" href={`/app/person/${id}/profile`}>Change the details</Link>}
        </div>
      </EmergencyCard>
    </>
  );
}
