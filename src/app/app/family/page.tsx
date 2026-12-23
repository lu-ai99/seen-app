import { Eye, ShieldCheck, Users } from "lucide-react";
import { Back, Head, Message, Point, Tile } from "@/components/ui";
import { SendLink, Submit } from "@/components/buttons";
import { requireFamily, siteOrigin } from "@/lib/family";
import { formatDate } from "@/lib/constants";
import { createInvite, revokeInvite, revokeShareLink } from "../actions";

export const metadata = { title: "Who can see this" };

const ROLE: Record<string, string> = { keeper: "Keeps the records", editor: "Can read and add", viewer: "Can read" };
type Member = { user_id: string; display_name: string | null; email: string; role: string };

export default async function Family({ searchParams }: { searchParams: Promise<{ invite?: string; new?: string; stopped?: string; error?: string }> }) {
  const { invite, new: openInvite, stopped, error } = await searchParams;
  const { supabase, familyId, user, isKeeper, canEdit } = await requireFamily();
  const now = new Date().toISOString();
  const [members, links, invites] = await Promise.all([
    supabase.rpc("family_member_names", { fid: familyId }),
    supabase.from("share_links").select("id, kind, expires_at, people(full_name)").eq("family_id", familyId).eq("revoked", false).gt("expires_at", now).order("expires_at"),
    isKeeper
      ? supabase.from("invites").select("id, label, role, token, expires_at").eq("family_id", familyId).eq("revoked", false).is("accepted_at", null).gt("expires_at", now).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (members.error || links.error || invites.error) throw new Error("Could not load who can see this");
  const list = (members.data ?? []) as Member[];
  const ready = (invites.data ?? []).find((i) => i.id === invite);
  const url = ready && `${await siteOrigin()}/invite/${ready.token}`;

  return (
    <>
      <Back href="/app" />
      <Head title="Who can see this" sub="These people can open every record in this family." />
      <Message error={error} saved={stopped && "Stopped. That link no longer works."} />

      {url && (
        <section className="stack">
          <h2>Your invitation is ready</h2>
          <div className="note"><p className="url">{url}</p></div>
          <Point icon={Users} title="It works once, for 7 days">Send it only to {ready.label || "the person you trust"}</Point>
          <SendLink url={url} title="An invitation to SEEN" />
        </section>
      )}

      <section>
        {list.map((m) => (
          <div key={m.user_id} className="line"><strong>{m.user_id === user.id ? "You" : m.display_name || m.email}</strong><span className="small muted">{ROLE[m.role] ?? m.role}</span></div>
        ))}
        {(invites.data ?? []).map((i) => (
          <div key={i.id} className="line">
            <span><strong>{i.label || "Invitation"}</strong><br /><span className="small muted">Waiting, until {formatDate(i.expires_at)}</span></span>
            <form action={revokeInvite}><input type="hidden" name="id" value={i.id} /><button className="link">Cancel</button></form>
          </div>
        ))}
      </section>

      {isKeeper && !url && (
        <details open={!!openInvite}>
          <summary className="add">Invite someone</summary>
          <form action={createInvite} className="stack">
            <Point icon={Eye} title="They see every record here">Yours and everyone’s in this family. Invite only people you trust with all of it.</Point>
            <label className="field"><span>Who is it for?</span><input name="label" maxLength={80} placeholder="A name, so you remember" /></label>
            <fieldset><legend>What can they do?</legend>
              <div className="chips">
                <label className="chip"><input type="radio" name="role" value="viewer" defaultChecked />Only read</label>
                <label className="chip"><input type="radio" name="role" value="editor" />Read and add</label>
              </div>
            </fieldset>
            <Submit busy="Making it">Make the invitation</Submit>
          </form>
        </details>
      )}

      <section className="section">
        <h2>Links that work now</h2>
        {(links.data ?? []).length ? (
          <div>{(links.data ?? []).map((l) => (
            <div key={l.id} className="line">
              <span><strong>{(l.people as unknown as { full_name: string } | null)?.full_name}, {l.kind === "emergency" ? "emergency card" : "page for a doctor"}</strong><br /><span className="small muted">Until {formatDate(l.expires_at)}</span></span>
              {canEdit && <form action={revokeShareLink}><input type="hidden" name="id" value={l.id} /><button className="link">Stop</button></form>}
            </div>
          ))}</div>
        ) : <p className="muted">None. Nobody outside the family can open anything.</p>}
      </section>

      <Tile href="/app/takeover" wide icon={ShieldCheck} title="Who can take over" sub="If I can’t do it myself" />
    </>
  );
}
