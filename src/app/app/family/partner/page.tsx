import { redirect } from "next/navigation";
import { Clock, Lock } from "lucide-react";
import { Back, Head, Message, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPeople, requireFamily } from "@/lib/family";
import { createInvite } from "../../actions";

export const metadata = { title: "Invite my partner" };

export default async function Partner({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { home, canInviteFor } = await requireFamily();
  const { me } = await getPeople();
  if (me ? !canInviteFor(me) : !home.canAdd) redirect("/app/family");
  return (
    <>
      <Back href="/app/family" />
      <Head title="Invite my partner" sub="They get their own private record. You each choose what to share." />
      <Message error={error} />
      <form action={createInvite} className="stack">
        <input type="hidden" name="for" value="partner" />
        <label className="field"><span>Their name</span><input name="label" required maxLength={80} /></label>
        <Point icon={Lock} title="Nothing is shared yet">You choose that after they join</Point>
        <Point icon={Clock} title="The invitation works once">For 7 days. Send it only to them</Point>
        <Submit busy="Making it">Make the invitation</Submit>
      </form>
    </>
  );
}
