import Link from "next/link";
import { sendMagicLink } from "./actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string; next?: string }> }) {
  const { sent, error, next } = await searchParams;
  return (
    <main className="shell">
      <div className="topbar"><Link className="wordmark" href="/"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></Link></div>
      <section className="section stack">
        <h1>Sign in</h1>
        <p className="muted small">We&apos;ll email you a secure sign-in link. No password needed.</p>
        {sent && <p className="success">Check your email and tap the link to sign in.</p>}
        {error && <p className="alert">{error}</p>}
        <form action={sendMagicLink} className="stack">
          {next && <input type="hidden" name="next" value={next} />}
          <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
          <button className="btn full" type="submit">Email me a sign-in link</button>
        </form>
      </section>
    </main>
  );
}
