import Link from "next/link";
import { cookies } from "next/headers";
import { sendMagicLink, verifyCode } from "./actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string; next?: string }> }) {
  const { sent, error, next } = await searchParams;
  const email = (await cookies()).get("seen_email")?.value;
  return (
    <main className="shell">
      <div className="topbar"><Link className="wordmark" href="/"><img src="/seen-mark.svg" alt="" />SEEN<span className="ar" lang="ar" dir="rtl">سين</span></Link></div>
      <section className="section stack">
        <h1>Sign in</h1>
        {error && <p className="alert">{error}</p>}

        {sent ? (
          <>
            <p className="muted small">We sent an email{email ? <> to <strong>{email}</strong></> : ""}. Type the 6-digit code from the email below, or tap the link in the email.</p>
            <form action={verifyCode} className="stack">
              {email && <input type="hidden" name="email" value={email} />}
              {!email && <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>}
              <label className="field"><span>6-digit code</span>
                <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,9}" maxLength={9} required placeholder="123456" style={{ fontSize: 22, letterSpacing: 6, textAlign: "center" }} />
              </label>
              <button className="btn full">Sign in</button>
            </form>
            <Link href="/login" className="small" style={{ color: "var(--sage)" }}>Use a different email or send a new code</Link>
          </>
        ) : (
          <>
            <p className="muted small">We&apos;ll email you a sign-in code. No password needed.</p>
            <form action={sendMagicLink} className="stack">
              {next && <input type="hidden" name="next" value={next} />}
              <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" defaultValue={email} /></label>
              <button className="btn full" type="submit">Email me a code</button>
            </form>
          </>
        )}
        <p className="tiny muted">Tip: if you opened SEEN from Instagram or WhatsApp, use the code: it works in any browser.</p>
      </section>
    </main>
  );
}
