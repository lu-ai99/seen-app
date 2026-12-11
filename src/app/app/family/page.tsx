import { headers } from "next/headers";
import { UserPlus, Crown, ShieldCheck } from "lucide-react";
import { requireFamily } from "@/lib/family";
import { revokeShareLink, createInvite, revokeInvite, setNextKeeper, transferKeeper } from "../actions";

function isFuture(iso: string) {
  return new Date(iso).getTime() > Date.now();
}

const ROLE_LABEL: Record<string, string> = { keeper: "Keeper", editor: "Can add records", viewer: "View only" };

export default async function FamilySharing({ searchParams }: { searchParams: Promise<{ invite?: string; saved?: string; error?: string }> }) {
  const { invite, saved, error } = await searchParams;
  const { supabase, familyId, familyName, user, isKeeper } = await requireFamily();
  const [{ data: members }, { data: links }, { data: invites }] = await Promise.all([
    supabase.rpc("family_member_names", { fid: familyId }),
    supabase.from("share_links").select("id, kind, expires_at, revoked, created_at, people(full_name)").eq("family_id", familyId).order("created_at", { ascending: false }).limit(20),
    isKeeper ? supabase.from("invites").select("id, label, role, expires_at, accepted_at, revoked").eq("family_id", familyId).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
  ]);
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  type Member = { user_id: string; display_name: string | null; email: string; role: string; is_next_keeper: boolean };
  const memberList = (members ?? []) as Member[];
  const others = memberList.filter((m) => m.user_id !== user.id);
  const nextKeeper = memberList.find((m) => m.is_next_keeper);
  const name = (m: Member) => m.display_name || m.email;

  return (
    <>
      <p className="eyebrow">No one has to do it alone</p>
      <h1 style={{ marginTop: 8 }}>{familyName}</h1>
      {saved && <p className="success section">Saved.</p>}
      {error && <p className="alert section">{error}</p>}

      <section className="section card stack">
        <h3>People with access</h3>
        {memberList.map((m) => (
          <div key={m.user_id} className="row between small">
            <span>{m.user_id === user.id ? "You" : name(m)}</span>
            <span className="row" style={{ gap: 6 }}>
              <span className="chip">{ROLE_LABEL[m.role] ?? m.role}</span>
              {m.is_next_keeper && <span className="chip" style={{ background: "var(--lavender-soft)" }}>Next keeper</span>}
            </span>
          </div>
        ))}
      </section>

      {isKeeper && (
        <section className="section card stack">
          <h3 className="row"><UserPlus size={18} /> Invite someone</h3>
          <p className="tiny muted">Create a private link and send it by WhatsApp or email. It works once and expires in 7 days.</p>
          {invite && (
            <div className="success">
              <strong>Invite link ready.</strong> Send it to the person you&apos;re inviting:<br />
              <code style={{ wordBreak: "break-all" }}>{origin}/invite/{invite}</code>
            </div>
          )}
          <form action={createInvite} className="stack">
            <div className="grid2">
              <label className="field"><span>Who is it for?</span><input name="label" placeholder="e.g. Karim, Nanny" /></label>
              <label className="field"><span>Access</span>
                <select name="role" defaultValue="viewer">
                  <option value="viewer">View only</option>
                  <option value="editor">Can add records</option>
                </select>
              </label>
            </div>
            <button className="btn full">Create invite link</button>
          </form>
          {(invites ?? []).length > 0 && (
            <div className="stack">
              {(invites ?? []).map((i) => {
                const status = i.accepted_at ? "joined" : i.revoked ? "cancelled" : isFuture(i.expires_at) ? "waiting" : "expired";
                return (
                  <div key={i.id} className="row between small">
                    <span>{i.label || "Invite"} · <span className="muted">{ROLE_LABEL[i.role]} · {status}</span></span>
                    {status === "waiting" && <form action={revokeInvite}><input type="hidden" name="id" value={i.id} /><button className="btn danger tiny">Cancel</button></form>}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <section className="section card stack">
        <h3 className="row"><Crown size={18} /> Keeper handover</h3>
        <p className="small muted">Choose who looks after the family&apos;s records if the keeper can&apos;t continue, so the history is never lost with one person.</p>
        <p className="small">Next keeper: <strong>{nextKeeper ? name(nextKeeper) : "not chosen yet"}</strong></p>
        {isKeeper && others.length > 0 && (
          <>
            <form action={setNextKeeper} className="row">
              <select name="member" defaultValue={nextKeeper?.user_id ?? ""} style={{ flex: 1 }} required>
                <option value="" disabled>Choose a family member</option>
                {others.map((m) => <option key={m.user_id} value={m.user_id}>{name(m)}</option>)}
              </select>
              <button className="btn secondary">Save</button>
            </form>
            <details>
              <summary className="small" style={{ color: "var(--danger)" }}>Hand over the keeper role now</summary>
              <form action={transferKeeper} className="stack" style={{ marginTop: 10 }}>
                <select name="member" required defaultValue="">
                  <option value="" disabled>Choose the new keeper</option>
                  {others.map((m) => <option key={m.user_id} value={m.user_id}>{name(m)}</option>)}
                </select>
                <label className="row small"><input type="checkbox" name="confirm" style={{ width: 18, height: 18 }} />I understand I will become a member who can add records, and they will manage the family.</label>
                <button className="btn danger">Hand over now</button>
              </form>
            </details>
          </>
        )}
        {isKeeper && !others.length && <p className="tiny muted">Invite a family member first, then choose them as the next keeper.</p>}
      </section>

      <section className="section card stack">
        <h3 className="row"><ShieldCheck size={18} /> Shared links</h3>
        {(links ?? []).map((l) => {
          const active = !l.revoked && isFuture(l.expires_at);
          const person = l.people as unknown as { full_name: string } | null;
          return (
            <div key={l.id} className="row between small">
              <span>{person?.full_name ?? "Summary"} · {l.kind === "emergency" ? "Emergency card" : "Doctor summary"} · <span className="muted">{active ? `until ${new Date(l.expires_at).toLocaleDateString()}` : l.revoked ? "revoked" : "expired"}</span></span>
              {active && <form action={revokeShareLink}><input type="hidden" name="id" value={l.id} /><button className="btn danger tiny">Revoke</button></form>}
            </div>
          );
        })}
        {!links?.length && <p className="tiny muted">No links shared yet.</p>}
      </section>
    </>
  );
}
