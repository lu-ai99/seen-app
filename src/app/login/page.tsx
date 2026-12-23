import Link from "next/link";
import { cookies } from "next/headers";
import { Back, Head, Message } from "@/components/ui";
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
        <Head title="Enter your code" sub={email ? `We sent it to ${email}.` : "We sent it to your email."} />
        <Message error={error} />
        <form action={verifyCode} className="stack">
          {email ? <input type="hidden" name="email" value={email} /> : emailField}
          <label className="field"><span>6-digit code</span>
            <input className="code-input" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,9}" maxLength={9} required placeholder="000000" />
          </label>
          <Submit busy="Checking">Continue</Submit>
        </form>
        <Link href="/login" className="link">Send a new code or change the email</Link>
        <p className="note">You can also tap the link in the email. If you opened SEEN from inside another app, the code is the easier way.</p>
      </main>
    );
  }
  return (
    <main className="shell">
      <Back href="/" />
      <Head title="Sign in" sub="There is no password to remember. We send a code to your email." />
      <Message error={error} />
      <form action={sendMagicLink} className="stack">
        {next && <input type="hidden" name="next" value={next} />}
        {emailField}
        <Submit busy="Sending">Send me a code</Submit>
      </form>
    </main>
  );
}
