import { completeOnboarding } from "./actions";

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="shell">
      <div className="topbar"><span className="wordmark"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></span></div>
      <section className="section stack">
        <p className="eyebrow">Welcome</p>
        <h1>Set up your family</h1>
        <p className="muted small">You&apos;ll be the family keeper: the person who looks after everyone&apos;s health records.</p>
        {error && <p className="alert">{error}</p>}
        <form action={completeOnboarding} className="stack">
          <label className="field"><span>Your name</span><input name="your_name" required /></label>
          <label className="field"><span>Family name</span><input name="family_name" placeholder="e.g. The Haddad family" required /></label>
          <div className="card warm small">
            <h3 style={{ marginBottom: 8 }}>Before you start</h3>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>SEEN stores the health records you choose to add, for your family only.</li>
              <li>SEEN organises and summarises records. It does not diagnose or give medical advice.</li>
              <li>You can share a summary with a doctor through a link that expires after 48 hours.</li>
              <li>You can delete any record at any time.</li>
            </ul>
          </div>
          <label className="row small"><input type="checkbox" name="consent" style={{ width: 18, height: 18 }} />
            I agree to SEEN storing my family&apos;s health records as described above.</label>
          <button className="btn full">Create my family</button>
        </form>
      </section>
    </main>
  );
}
