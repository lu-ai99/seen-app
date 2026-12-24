import Link from "next/link";
import { Eye, Lock, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Head, Logo, Message, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { acceptInvite } from "./actions";

export const metadata = { title: "An invitation", robots: { index: false, follow: false } };

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { count } = user ? await supabase.from("people").select("id", { count: "exact", head: true }).eq("owner_user_id", user.id) : { count: 0 };

  return (
    <main className="shell">
      <Logo />
      <Head title="You are invited to SEEN" sub={count ? "You keep the record you have. You each choose what to share." : "You get your own private health record. You each choose what to share."} />
      <Message error={error} />
      <div className="stack">
        <Point icon={Lock} title={count ? "Your record stays private" : "Your record starts private"}>Even from the person who invited you</Point>
        <Point icon={Eye} title="You see only what they share">They choose that, and can change it</Point>
        <Point icon={Users} title="They will know you joined">Your name shows in their list</Point>
      </div>
      <p className="note">Accept only if you know who sent this.</p>
      <div className="stack push">
        {user ? (
          <form action={acceptInvite} className="stack">
            <input type="hidden" name="token" value={token} />
            <p className="small muted">Signed in as {user.email}</p>
            <Submit busy="Joining">Accept</Submit>
          </form>
        ) : (
          <Link className="btn" href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>Sign in to accept</Link>
        )}
        <Link className="btn outline" href="/">No, thank you</Link>
      </div>
    </main>
  );
}
