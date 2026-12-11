import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { acceptInvite } from "./actions";

export const metadata = { title: "SEEN · Family invite", robots: { index: false, follow: false } };

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <main className="shell">
      <div className="topbar"><span className="wordmark"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></span></div>
      <section className="hero stack" style={{ marginTop: 24 }}>
        <p className="eyebrow">Care. Connected.</p>
        <h1 style={{ fontSize: 30 }}>You&apos;ve been invited to a family on SEEN</h1>
        <p>Someone in your family wants to share their health records with you, so the history is never lost with one person.</p>
      </section>
      {error && <p className="alert section">{error}</p>}
      <section className="section stack">
        {user ? (
          <form action={acceptInvite}>
            <input type="hidden" name="token" value={token} />
            <p className="small muted" style={{ marginBottom: 10 }}>Signed in as {user.email}</p>
            <button className="btn full">Join the family</button>
          </form>
        ) : (
          <Link className="btn full" href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>Sign in to accept</Link>
        )}
        <p className="tiny muted">Only accept invites from people you know.</p>
      </section>
    </main>
  );
}
