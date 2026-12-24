import Link from "next/link";
import { Back } from "@/components/ui";
import { EmergencyCard } from "@/components/EmergencyCard";
import { PrintButton } from "@/components/buttons";
import { SaveOnPhone } from "@/components/SaveOnPhone";
import { firstName } from "@/lib/names";
import { getPerson, requireFamily } from "@/lib/family";

export const metadata = { title: "Emergency card" };

export default async function EmergencyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ preg?: string; private?: string }> }) {
  const { id } = await params;
  const { preg, private: showPrivate } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  const [conditions, allergies, medications, pregnancy] = await Promise.all([
    supabase.from("conditions").select("name, part").eq("person_id", id).order("created_at"),
    supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("local_name, strength, part").eq("person_id", id).eq("is_current", true).order("created_at"),
    supabase.from("pregnancies").select("due_date").eq("person_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1),
  ]);
  if (conditions.error || allergies.error || medications.error || pregnancy.error) throw new Error("Could not load the emergency card");
  const due = pregnancy.data[0]?.due_date as string | undefined;
  // Private items stay off the card a stranger may read. For a card shared with me, the database already left them out.
  const keep = (r: { part: string | null }) => !canEdit || !!showPrivate || !r.part;
  const hidden = canEdit && [...conditions.data, ...medications.data].filter((r) => r.part).length;
  const href = (change: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ preg: preg ?? "", private: showPrivate ?? "", ...change }).filter(([, v]) => v));
    return `/app/person/${id}/emergency${q.size ? `?${q}` : ""}`;
  };
  return (
    <>
      <Back white href={isMe ? "/app" : `/app/person/${id}`} />
      <EmergencyCard pregnancyDue={preg ? due : null}
        data={{ person, conditions: conditions.data.filter(keep), allergies: allergies.data, medications: medications.data.filter(keep) }}>
        <div className="stack no-print">
          {due && <Link className="btn outline" href={href({ preg: preg ? "" : "1" })}>{preg ? "Take the pregnancy off this card" : isMe ? "Show my pregnancy on this card" : "Show the pregnancy on this card"}</Link>}
          {!!hidden && <Link className="btn outline" href={href({ private: showPrivate ? "" : "1" })}>{showPrivate ? "Take private items off this card" : `Show ${hidden} private ${hidden === 1 ? "item" : "items"} on this card`}</Link>}
          <div className={canEdit ? "two" : undefined}>
            {canEdit && <Link className="btn outline" href={`/app/person/${id}/share?kind=emergency`}>Share this card</Link>}
            <PrintButton />
          </div>
          <SaveOnPhone title={`${firstName(person.full_name)}’s emergency card`} />
          {canEdit && <Link className="btn outline" href={`/app/person/${id}/profile`}>Change the details</Link>}
        </div>
      </EmergencyCard>
    </>
  );
}
