import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <main className="shell">
      <div className="topbar"><span className="wordmark"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></span>
        <Link className="btn ghost" href={user ? "/app" : "/login"}>{user ? "Open my family" : "Sign in"}</Link>
      </div>
      <section className="hero stack" style={{ marginTop: 24 }}>
        <p className="eyebrow">Care. Connected.</p>
        <h1 style={{ fontSize: 36 }}>Your family&apos;s health history, never lost again.</h1>
        <p>Every record, every country, every family member, in one place. Ready for any doctor in seconds.</p>
        <Link className="btn light full" href={user ? "/app" : "/login"}>{user ? "Open my family" : "Get started"}</Link>
      </section>
      <section className="section stack">
        {[
          ["Every record, every country", "Lab results, prescriptions and vaccines from home and abroad, organised by person."],
          ["Ready for any doctor", "One clear page with conditions, medicines, allergies and recent results."],
          ["Built for the family keeper", "Share access with the people you trust, and choose who takes over if you can't."],
        ].map(([t, d]) => (
          <div key={t} className="card care"><h3>{t}</h3><p className="small muted" style={{ marginTop: 6 }}>{d}</p></div>
        ))}
      </section>
      <p className="tiny muted section">SEEN organises your family&apos;s own records. It does not diagnose or give medical advice.</p>
    </main>
  );
}
