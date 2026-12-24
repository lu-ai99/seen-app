import Link from "next/link";
import { ChevronRight, ShieldCheck, UserPlus, Users } from "lucide-react";
import { AddLink, Back, Head, Message, Point, Tile } from "@/components/ui";
import { SendLink } from "@/components/buttons";
import { getPeople, getSharing, isChild, pickName, requireFamily, shortName, siteOrigin } from "@/lib/family";
import { formatDate, levelLabel } from "@/lib/constants";
import { revokeInvite, revokeShareLink } from "../actions";

export const metadata = { title: "Who can see this" };

const LINK_NAME: Record<string, string> = { emergency: "emergency card", school: "page for school", summary: "page for a doctor" };

export default async function Family({ searchParams }: { searchParams: Promise<{ invite?: string; saved?: string; stopped?: string; cancelled?: string; error?: string }> }) {
  const { invite, saved, stopped, cancelled, error } = await searchParams;
  const { supabase, user, canInviteFor } = await requireFamily();
  const now = new Date().toISOString();
  const [{ me, others: people }, { others, othersFor, access, nameOf }, links, invites] = await Promise.all([
    getPeople(), getSharing(),
    supabase.from("share_links").select("id, kind, expires_at, person_id").eq("revoked", false).gt("expires_at", now).order("expires_at"),
    supabase.from("invites").select("id, label, token, expires_at").eq("created_by", user.id).eq("revoked", false).is("accepted_at", null).gt("expires_at", now).order("created_at", { ascending: false }),
  ]);
  if (links.error || invites.error) throw new Error("Could not load who can see this");
  const ready = invites.data.find((i) => i.id === invite);
  const url = ready && `${await siteOrigin()}/invite/${ready.token}`;
  const linkFor = (id: string) => { const p = [me, ...people].find((x) => x?.id === id); return p && pickName(p, null); };
  const kept = people.filter((p) => p.canEdit);
  // Someone whose family I joined is not in mine, so my own record cannot be shared with them yet
  const near = me ? othersFor(me) : [], apart = me ? others.filter((m) => !near.includes(m)) : [];

  return (
    <>
      <Back href="/app" />
      <Head title="Who can see this" sub="Each record is shared by itself, and only by you." />
      <Message error={error} saved={saved ? "Saved." : stopped ? "Stopped. That link no longer works." : cancelled && "Cancelled. That invitation no longer works."} />

      {url && (
        <section className="stack">
          <h2>Your invitation is ready</h2>
          <div className="note"><p className="url">{url}</p></div>
          <Point icon={Users} title="It works once, for 7 days">Send it only to {ready.label || "the person you trust"}</Point>
          <SendLink url={url} title="An invitation to SEEN" />
        </section>
      )}

      {me && (
        <section>
          <h2>My own record</h2>
          {near.map((m) => {
            const level = access.find((a) => a.person_id === me.id && a.user_id === m.user_id)?.level;
            return (
              <Link key={m.user_id} href={`/app/family/${m.user_id}`} className="record-row">
                <span className="row-text"><strong>{nameOf(m.user_id)}</strong><span>{level ? `Can see: ${levelLabel(level).toLowerCase()}` : "Can see nothing yet"}</span></span>
                <ChevronRight className="arrow" aria-hidden />
              </Link>
            );
          })}
          {!near.length && <p className="muted">Only you can see it.</p>}
          {apart.length > 0 && <p className="small muted">You joined the family of {apart.map((m) => nameOf(m.user_id)).join(" and ")}. That does not show them your record. To share it, invite them too.</p>}
        </section>
      )}

      {kept.map((p) => (
        <section key={p.id}>
          <h2>{shortName(p)}</h2>
          {access.filter((a) => a.person_id === p.id).map((a) => (
            <div key={a.user_id} className="line">
              <strong>{nameOf(a.user_id)}</strong>
              <span className="small muted">{a.level === "manager" ? "Can see and edit" : "Helper, can only read"}</span>
            </div>
          ))}
          <Link className="link" href={`/app/person/${p.id}/helper`}>{access.some((a) => a.person_id === p.id && a.level === "helper") ? "Change helpers" : "Add a helper"}</Link>
        </section>
      ))}

      {invites.data.length > 0 && (
        <section>
          <h2>Waiting for an answer</h2>
          {invites.data.map((i) => (
            <div key={i.id} className="line">
              <span><strong>{i.label || "Invitation"}</strong><br /><span className="small muted">Until {formatDate(i.expires_at)}</span></span>
              <form action={revokeInvite}><input type="hidden" name="id" value={i.id} /><button className="link">Cancel</button></form>
            </div>
          ))}
        </section>
      )}

      {!url && (canInviteFor(me) || kept.some(canInviteFor)) && (
        <div className="stack">
          {canInviteFor(me) && <AddLink href="/app/family/partner">Invite my partner</AddLink>}
          {kept.some(canInviteFor) && <Tile href="/app/family/parent" wide tone="midnight" icon={UserPlus} title={kept.some(isChild) ? "The other parent" : "Someone who helps me care"} sub="Can see and edit the people you pick" />}
        </div>
      )}

      <section>
        <h2>Links that work now</h2>
        {links.data.map((l) => (
          <div key={l.id} className="line">
            <span><strong>{linkFor(l.person_id)}, {LINK_NAME[l.kind] ?? LINK_NAME.summary}</strong><br /><span className="small muted">Until {formatDate(l.expires_at)}</span></span>
            <form action={revokeShareLink}><input type="hidden" name="id" value={l.id} /><button className="link">Stop</button></form>
          </div>
        ))}
        {!links.data.length && <p className="muted">None.</p>}
      </section>

      <Tile href="/app/takeover" wide icon={ShieldCheck} title="Who can take over" sub="If I can’t do it myself" />
    </>
  );
}
