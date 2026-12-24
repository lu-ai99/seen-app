import { createClient } from "@/lib/supabase/server";
import { DoctorPage, type DoctorPageData } from "@/components/DoctorPage";
import { EmergencyCard, type EmergencyData } from "@/components/EmergencyCard";
import { SchoolFacts, type SchoolData } from "@/components/SchoolFacts";
import { Head, Logo } from "@/components/ui";
import { PrintButton } from "@/components/buttons";
import { formatDate, todayIso } from "@/lib/constants";

export const metadata = { title: "Shared health page", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_shared_summary", { share_token: token });
  if (error) throw new Error("Could not open the shared page");

  if (!data) {
    return (
      <main className="shell">
        <Logo />
        <Head title="This link no longer works" sub="It has ended or was stopped. Ask the person who sent it for a new one." />
      </main>
    );
  }
  const shared = data as { kind?: string; expires_at: string; pregnancy_due?: string | null; picked_for?: string };
  if (shared.kind === "emergency") return <main className="shell"><EmergencyCard data={data as EmergencyData} /></main>;
  return (
    <main className="shell">
      <div className="hello no-print"><Logo /><span className="small muted">Read only, until {formatDate(shared.expires_at)}</span></div>
      {shared.kind === "school"
        ? <SchoolFacts data={data as SchoolData} />
        : <DoctorPage data={data as DoctorPageData} preparedOn={todayIso()} pregnancyDue={shared.pregnancy_due} includePrivate shared pickedFor={shared.picked_for} />}
      <div className="no-print"><PrintButton /></div>
    </main>
  );
}
