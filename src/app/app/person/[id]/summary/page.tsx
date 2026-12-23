import Link from "next/link";
import { Back, Message } from "@/components/ui";
import { PrintButton } from "@/components/buttons";
import { DoctorPage } from "@/components/DoctorPage";
import { getPerson, requireFamily } from "@/lib/family";
import { isMentalHealth, todayIso } from "@/lib/constants";

export const metadata = { title: "Page for the doctor" };

export default async function SummaryPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ show?: string; mind?: string; preg?: string; saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const { show, mind, preg, saved, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();
  const { person, isMe } = await getPerson(id);
  const [conditions, allergies, medications, records, pregnancy] = await Promise.all([
    supabase.from("conditions").select("name, since").eq("person_id", id).order("created_at"),
    supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("local_name, generic_name, strength, country").eq("person_id", id).eq("is_current", true).order("created_at"),
    supabase.from("records").select("type, title, record_date, country, provider, notes, specialty").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false }),
    supabase.from("pregnancies").select("due_date").eq("person_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1),
  ]);
  // A page with something silently missing is worse than no page
  if (conditions.error || allergies.error || medications.error || records.error || pregnancy.error) throw new Error("Could not load the page");
  const due = pregnancy.data[0]?.due_date as string | undefined;
  const hasMind = records.data.some((r) => isMentalHealth(r.specialty));
  const href = (change: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ mind: mind ?? "", preg: preg ?? "", show: show ?? "", ...change }).filter(([, v]) => v));
    return `/app/person/${id}/summary${q.size ? `?${q}` : ""}`;
  };

  return (
    <>
      {!show && <Back href={isMe ? "/app" : `/app/person/${id}`} />}
      {!show && <Message error={error} saved={saved && "Your page is ready."} />}
      <DoctorPage preparedOn={todayIso()} pregnancyDue={preg ? due : null} includeMind={!!mind}
        data={{ person, conditions: conditions.data, allergies: allergies.data, medications: medications.data, records: records.data }} />
      {show ? (
        <Link className="btn outline no-print" href={href({ show: "" })}>Close</Link>
      ) : (
        <div className="stack no-print">
          <Link className="btn" href={href({ show: "1" })}>Show the doctor</Link>
          <div className={canEdit ? "two" : undefined}>
            {canEdit && <Link className="btn outline" href={`/app/person/${id}/share`}>Send a link</Link>}
            <PrintButton />
          </div>
          {due && <Link className="link" href={href({ preg: preg ? "" : "1" })} scroll={false}>{preg ? "Take the pregnancy off this page" : "Show the pregnancy on this page"}</Link>}
          {hasMind && <Link className="link" href={href({ mind: mind ? "" : "1" })} scroll={false}>{mind ? "Take mental health records off this page" : "Add mental health records to this page"}</Link>}
          {!due && !hasMind ? null : <p className="small muted">These choices are for showing and printing. A link you send leaves both out.</p>}
        </div>
      )}
    </>
  );
}
