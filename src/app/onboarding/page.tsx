import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MODULES } from "@/lib/constants";
import { completeOnboarding } from "./actions";

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: membership } = await supabase.from("family_memberships").select("family_id").eq("user_id", user.id).limit(1).maybeSingle();
  const joining = Boolean(membership); // invited into an existing family

  return (
    <main className="shell">
      <div className="topbar"><span className="wordmark"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></span></div>
      <section className="section stack">
        <p className="eyebrow">Welcome to SEEN</p>
        <h1>{joining ? "You've been invited" : "Let's set up your SEEN"}</h1>
        <p className="muted small">{joining ? "Add your name and agree to how records are kept, then you'll see the family." : "A few quick choices. You can change everything later in Settings."}</p>
        {error && <p className="alert">{error}</p>}

        <form action={completeOnboarding} className="stack">
          <label className="field"><span>Your name</span><input name="your_name" required /></label>

          {!joining && (
            <>
              <div className="card stack">
                <h3>Who are you keeping records for?</h3>
                <label className="choice"><input type="radio" name="account_mode" value="personal" /> <span><strong>Just me</strong><br /><span className="tiny muted">Great for travellers and nomads. You can add family any time.</span></span></label>
                <label className="choice"><input type="radio" name="account_mode" value="family" defaultChecked /> <span><strong>Me and my family</strong><br /><span className="tiny muted">Children, partner, parents: everyone in one place.</span></span></label>
              </div>

              <div className="card stack">
                <h3>What brings you to SEEN?</h3>
                <p className="tiny muted">Choose any. These switch on extra sections.</p>
                {MODULES.map((m) => (
                  <label key={m.value} className="choice">
                    <input type="checkbox" name="modules" value={m.value} />
                    <span><strong>{m.emoji} {m.label}</strong><br /><span className="tiny muted">{m.hint}</span></span>
                  </label>
                ))}
                <label className="field"><span>Due date (if you&apos;re pregnant)</span><input type="date" name="due_date" /></label>
              </div>

              <div className="card stack">
                <h3>A little about you</h3>
                <div className="grid2">
                  <label className="field"><span>Sex</span>
                    <select name="sex" defaultValue=""><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option></select>
                  </label>
                  <label className="field"><span>Family or account name (optional)</span><input name="family_name" placeholder="e.g. The Haddad family" /></label>
                </div>
                <label className="field"><span>Countries where you&apos;ve received care</span><input name="countries" placeholder="e.g. Egypt, Kuwait, UAE" /></label>
              </div>
            </>
          )}

          <div className="card warm small">
            <h3 style={{ marginBottom: 8 }}>Before you start</h3>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>SEEN stores the health records you choose to add, for you and your family only.</li>
              <li>SEEN organises and summarises records. It does not diagnose or give medical advice.</li>
              <li>You decide who sees what. Doctor links expire on their own.</li>
              <li>You can delete any record at any time.</li>
            </ul>
          </div>
          <label className="row small"><input type="checkbox" name="consent" style={{ width: 18, height: 18 }} />
            I agree to SEEN storing these health records as described above.</label>
          <button className="btn full">{joining ? "Join the family" : "Start using SEEN"}</button>
        </form>
      </section>
    </main>
  );
}
