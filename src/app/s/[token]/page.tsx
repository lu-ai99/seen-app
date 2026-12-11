import { createClient } from "@/lib/supabase/server";
import { Summary, type SummaryData } from "@/components/Summary";
import { EmergencyCard, type EmergencyData } from "@/components/EmergencyCard";

export const metadata = { title: "SEEN · Shared health information", robots: { index: false, follow: false } };

export default async function SharedSummary({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_shared_summary", { share_token: token });

  return (
    <main className="shell">
      <div className="topbar"><span className="wordmark"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></span><span className="tiny muted">Shared by the patient&apos;s family</span></div>
      {data ? (
        <>
          <p className="tiny muted" style={{ marginBottom: 12 }}>This link expires {new Date((data as { expires_at: string }).expires_at).toUTCString()}.</p>
          {(data as { kind?: string }).kind === "emergency"
            ? <EmergencyCard data={data as EmergencyData} />
            : <Summary data={data as SummaryData} preparedOn={new Date().toISOString().slice(0, 10)} />}
        </>
      ) : (
        <div className="card section"><h2>This link has expired</h2><p className="muted small" style={{ marginTop: 6 }}>Ask the family to share a new link from SEEN.</p></div>
      )}
    </main>
  );
}
