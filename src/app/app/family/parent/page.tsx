import Link from "next/link";
import { redirect } from "next/navigation";
import { Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPeople, getSharing, isChild, pickName, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { addOtherParent, createInvite } from "../../actions";

export const metadata = { title: "The other parent" };

export default async function OtherParent({ searchParams }: { searchParams: Promise<{ member?: string; error?: string }> }) {
  const { member, error } = await searchParams;
  const { canInviteFor } = await requireFamily();
  const [{ others: people }, { others, access, nameOf }] = await Promise.all([getPeople(), getSharing()]);
  const kept = people.filter((p) => p.canEdit);
  if (!kept.length) redirect("/app/family");
  const mayInvite = kept.filter(canInviteFor);
  const chosen = others.find((m) => m.user_id === member) ?? (member !== "new" ? others[0] : undefined);
  const name = chosen && firstName(nameOf(chosen.user_id));
  const already = (pid: string) => !!chosen && access.some((a) => a.person_id === pid && a.user_id === chosen.user_id && a.level === "manager");
  // Someone already here can only be given people of a family they belong to
  const open = chosen ? kept.filter((p) => chosen.families.includes(p.family_id) && !already(p.id)) : mayInvite;
  const children = kept.some(isChild);

  return (
    <>
      <Back href="/app/family" />
      <Head title={children ? "The other parent" : "Someone who helps me care"} sub={`${name ?? "They"} can see and edit the ${children ? "children" : "people"} you pick.`} />
      <Message error={error} />
      {others.length > 0 && (
        <nav className="chips" aria-label="Who is it?">
          {others.map((m) => <Link key={m.user_id} className="chip" href={`/app/family/parent?member=${m.user_id}`} aria-current={m.user_id === chosen?.user_id ? "true" : undefined}>{firstName(nameOf(m.user_id))}</Link>)}
          {mayInvite.length > 0 && <Link className="chip" href="/app/family/parent?member=new" aria-current={!chosen ? "true" : undefined}>Someone new</Link>}
        </nav>
      )}
      {kept.filter((p) => already(p.id)).map((p) => <p key={p.id} className="note">{name} can already see and edit {firstName(p.full_name)}.</p>)}
      {open.length > 0 && (
        <form key={chosen?.user_id ?? "new"} action={chosen ? addOtherParent : createInvite} className="stack">
          {chosen ? <input type="hidden" name="member" value={chosen.user_id} /> : (
            <>
              <input type="hidden" name="for" value="parent" />
              <label className="field"><span>Their name</span><input name="label" required maxLength={80} /></label>
            </>
          )}
          <div>{open.map((p) => <label key={p.id} className="switch">{pickName(p, null)}<input type="checkbox" name="child" value={p.id} defaultChecked={open.length === 1} /></label>)}</div>
          <p className="note">You both have the same control. In the app, neither can remove the other, so choose with care.</p>
          <p className="small muted">{name ?? "They"} still {name ? "sees" : "see"} only what you share of your own record.</p>
          <Submit busy={chosen ? "Saving" : "Making it"}>{chosen ? "Save" : "Make the invitation"}</Submit>
        </form>
      )}
    </>
  );
}
