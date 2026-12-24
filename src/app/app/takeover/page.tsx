import Link from "next/link";
import { Back, Fact, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { requireFamily, type Family } from "@/lib/family";
import { setNextKeeper, transferKeeper } from "../actions";

export const metadata = { title: "Who can take over" };
type Member = { user_id: string; display_name: string | null; email: string; role: string; is_next_keeper: boolean };

export default async function TakeOver({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { saved, error } = await searchParams;
  const { supabase, families, home } = await requireFamily();
  // Mine first, then the families I help to look after. A helper elsewhere has no part in this
  const shown = [home, ...families.filter((f) => f.id !== home.id && f.canAdd)];
  const members = await Promise.all(shown.map((f) => supabase.rpc("family_member_names", { fid: f.id })));
  if (members.some((m) => m.error)) throw new Error("Could not load your family");

  return (
    <>
      <Back href="/app" />
      <Head title="Who can take over" sub="Someone you trust, if you can’t look after your family’s records." />
      <Message error={error} saved={saved && "Saved."} />
      {shown.map((f, i) => shown.length > 1
        ? <section key={f.id} className="stack"><h2>{f.name}</h2><OneFamily family={f} members={members[i].data ?? []} /></section>
        : <OneFamily key={f.id} family={f} members={members[i].data ?? []} />)}
    </>
  );
}

async function OneFamily({ family, members }: { family: Family; members: Member[] }) {
  const { user } = await requireFamily();
  const isKeeper = family.role === "keeper";
  const others = members.filter((m) => m.user_id !== user.id);
  const next = members.find((m) => m.is_next_keeper);
  const keeper = members.find((m) => m.role === "keeper");
  const name = (m: Member) => (m.user_id === user.id ? "You" : m.display_name || m.email);

  return (
    <>
      <div className="stack tight">
        <Fact label="Looks after the records now" tone="midnight">{keeper ? name(keeper) : "Nobody"}</Fact>
        <Fact label="Can take over" tone="tint">{next ? name(next) : "Nobody chosen yet"}</Fact>
      </div>
      {isKeeper && !others.length && (
        <>
          <p className="note">First invite the person you trust. Once they join, you can choose them here.</p>
          <Link className="btn" href="/app/family/partner">Invite someone</Link>
        </>
      )}
      {isKeeper && others.length > 0 && (
        <>
          <form action={setNextKeeper} className="stack">
            <input type="hidden" name="family_id" value={family.id} />
            <fieldset><legend>Choose someone</legend>
              <div className="stack tight">
                {others.map((m) => <label key={m.user_id} className="chip"><input type="radio" name="member" value={m.user_id} required defaultChecked={m.is_next_keeper} />{name(m)}</label>)}
              </div>
            </fieldset>
            <p className="small muted">Nothing happens by itself. You hand over when it is needed.</p>
            <Submit>Save</Submit>
          </form>
          {next && next.user_id !== user.id && (
            <details>
              <summary className="link">Hand over now</summary>
              <form action={transferKeeper} className="stack">
                <input type="hidden" name="family_id" value={family.id} />
                <input type="hidden" name="member" value={next.user_id} />
                <p className="note">{name(next)} will keep this family, and can see and edit the children and others you look after. So can you. Your own record stays only yours. Only {name(next)} can give this back to you.</p>
                <label className="tick"><input type="checkbox" name="confirm" required /><span>I understand, hand over to {name(next)}.</span></label>
                <Submit className="btn dark" busy="Handing over">Hand over now</Submit>
              </form>
            </details>
          )}
        </>
      )}
    </>
  );
}
