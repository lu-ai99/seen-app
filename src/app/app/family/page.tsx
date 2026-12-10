import { requireFamily } from "@/lib/family";
import { revokeShareLink } from "../actions";

function isFuture(iso: string) {
  return new Date(iso).getTime() > Date.now();
}

export default async function FamilySharing() {
  const { supabase, familyId, role, user } = await requireFamily();
  const [{ data: members }, { data: links }] = await Promise.all([
    supabase.from("family_memberships").select("user_id, role, is_next_keeper").eq("family_id", familyId),
    supabase.from("share_links").select("id, expires_at, revoked, created_at, people(full_name)").eq("family_id", familyId).order("created_at", { ascending: false }).limit(20),
  ]);

  return (
    <>
      <p className="eyebrow">No one has to do it alone</p>
      <h1 style={{ marginTop: 8 }}>Sharing</h1>

      <section className="section card stack">
        <h3>People with access</h3>
        {(members ?? []).map((m) => (
          <div key={m.user_id} className="row between small">
            <span>{m.user_id === user.id ? "You" : "Family member"}</span>
            <span className="chip">{m.role}{m.is_next_keeper ? " · next keeper" : ""}</span>
          </div>
        ))}
        <p className="tiny muted">Inviting family members (view only, add records) and choosing the next keeper are coming next. You are the {role}.</p>
      </section>

      <section className="section card stack">
        <h3>Doctor links</h3>
        {(links ?? []).map((l) => {
          const active = !l.revoked && isFuture(l.expires_at);
          const person = l.people as unknown as { full_name: string } | null;
          return (
            <div key={l.id} className="row between small">
              <span>{person?.full_name ?? "Summary"} · <span className="muted">{active ? `expires ${new Date(l.expires_at).toLocaleString()}` : l.revoked ? "revoked" : "expired"}</span></span>
              {active && <form action={revokeShareLink}><input type="hidden" name="id" value={l.id} /><button className="btn danger tiny">Revoke</button></form>}
            </div>
          );
        })}
        {!links?.length && <p className="tiny muted">No links shared yet.</p>}
      </section>
    </>
  );
}
