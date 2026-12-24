import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { Back, Message } from "@/components/ui";
import { PrintButton } from "@/components/buttons";
import { DoctorPage, type DoctorPageData } from "@/components/DoctorPage";
import { getPerson, requireFamily } from "@/lib/family";
import { isPrivate, todayIso } from "@/lib/constants";

export const metadata = { title: "Page for the doctor" };

export default async function SummaryPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ show?: string; mind?: string; preg?: string; periods?: string; saved?: string; visit?: string; error?: string }>;
}) {
  const { id } = await params;
  const { show, mind, preg, periods, saved, visit, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  if (person.access === "card") redirect(`/app/person/${id}/emergency`);
  // Someone who was given "my page" gets exactly that page from the database, and no list of papers
  if (person.access === "page") {
    const { data, error: pageError } = await supabase.rpc("get_person_page", { pid: id });
    if (pageError || !data) throw new Error("Could not load the page");
    return (
      <>
        <Back href={`/app/person/${id}`} />
        <DoctorPage preparedOn={todayIso()} data={data as DoctorPageData} pregnancyDue={(data as { pregnancy_due?: string | null }).pregnancy_due} includePrivate shared />
        <div className="no-print"><PrintButton /></div>
      </>
    );
  }
  const [conditions, allergies, medications, records, pregnancy] = await Promise.all([
    supabase.from("conditions").select("name, since, part").eq("person_id", id).order("created_at"),
    supabase.from("allergies").select("substance, reaction").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("local_name, generic_name, strength, country, part").eq("person_id", id).eq("is_current", true).order("created_at"),
    supabase.from("records").select("type, title, record_date, country, provider, notes, specialty, part").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false }),
    supabase.from("pregnancies").select("due_date").eq("person_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1),
  ]);
  const dates = canEdit && periods ? await supabase.from("periods").select("started_on, ended_on, flow, pain").eq("person_id", id).order("started_on", { ascending: false }).limit(12) : null;
  if (dates?.error) throw new Error("Could not load the page");
  // A page with something silently missing is worse than no page
  if (conditions.error || allergies.error || medications.error || records.error || pregnancy.error) throw new Error("Could not load the page");
  const due = pregnancy.data[0]?.due_date as string | undefined;
  const hasPrivate = canEdit && [...records.data, ...medications.data, ...conditions.data].some(isPrivate);
  const href = (change: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ mind: mind ?? "", preg: preg ?? "", periods: periods ?? "", show: show ?? "", ...change }).filter(([, v]) => v));
    return `/app/person/${id}/summary${q.size ? `?${q}` : ""}`;
  };

  return (
    <>
      {!show && <Back href={isMe ? "/app" : `/app/person/${id}`} />}
      {!show && <Message error={error} saved={saved && "Your page is ready."} />}
      {!show && visit && <Link className="btn outline no-print" href={`/app/record/${visit}`}><CalendarPlus aria-hidden />Add this visit to my calendar</Link>}
      <DoctorPage preparedOn={todayIso()} pregnancyDue={preg ? due : null} includePrivate={!!mind || !canEdit}
        data={{ person, conditions: conditions.data, allergies: allergies.data, medications: medications.data, records: records.data, periods: dates?.data ?? undefined }} />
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
          {dates && <Link className="link" href={href({ periods: "" })} scroll={false}>Take the periods off this page</Link>}
          {hasPrivate && <Link className="link" href={href({ mind: mind ? "" : "1" })} scroll={false}>{mind ? "Take private records off this page" : "Add private records to this page"}</Link>}
          {canEdit && (due || hasPrivate || dates) && <p className="small muted">These choices are for showing and printing. For a link, you choose again.</p>}
        </div>
      )}
    </>
  );
}
