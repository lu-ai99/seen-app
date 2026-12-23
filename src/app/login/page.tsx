import Link from "next/link";
import { cookies } from "next/headers";
import { MailOpen } from "lucide-react";
import { Back, Head, Message, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { sendMagicLink, verifyCode } from "./actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ sent?: string; error?: string; next?: string }> }) {
  const { sent, error, next } = await searchParams;
  const email = (await cookies()).get("seen_email")?.value;
  const emailField = <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" defaultValue={email} /></label>;

  if (sent) {
    return (
      <main className="shell">
        <Back href="/login" />
        <Head title="Check your email" sub={email ? `We sent a message to ${email}.` : "We sent you a message."} />
        <Message error={error} />
        <Point icon={MailOpen} title="Open it and tap the link">Use this same phone or computer, and this same browser</Point>
        <details open={!!error}>
          <summary className="link">My email shows a code</summary>
          <form action={verifyCode} className="stack">
            {email ? <input type="hidden" name="email" value={email} /> : emailField}
            <label className="field"><span>6-digit code</span>
              <input className="code-input" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,9}" maxLength={9} required placeholder="000000" />
            </label>
            <Submit busy="Checking">Continue</Submit>
          </form>
        </details>
        <Link href="/login" className="link">Send it again or change the email</Link>
      </main>
    );
  }
  return (
    <main className="shell">
      <Back href="/" />
      <Head title="Sign in" sub="There is no password to remember. We email you a link to sign in." />
      <Message error={error} />
      <form action={sendMagicLink} className="stack">
        {next && <input type="hidden" name="next" value={next} />}
        {emailField}
        <Submit busy="Sending">Email me a sign-in link</Submit>
      </form>
    </main>
  );
}
