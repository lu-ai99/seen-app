import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Message } from "@/components/ui";
import { Cover } from "@/components/cover/Cover";

export default async function Welcome({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return (
    <main className="shell welcome">
      <Cover />
      <Message saved={deleted && !user && "Your account is deleted. Take care."} />
      <header className="stack">
        <h1>Your whole health history, in one place</h1>
        <p className="muted">Keep your tests, scans, prescriptions and vaccinations together. Bring one clear page to any doctor, in any country.</p>
      </header>
      <div className="stack push">
        <Link className="btn" href={user ? "/app" : "/login"}>{user ? "Open my SEEN" : "Get started"}</Link>
        <Link className="btn outline" href="/example">See an example page</Link>
        <p className="small muted">SEEN keeps your own records in order. It does not diagnose or give medical advice.</p>
      </div>
    </main>
  );
}
