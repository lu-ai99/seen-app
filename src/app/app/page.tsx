import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { requireFamily, initials } from "@/lib/family";
import { addPerson } from "./actions";

export default async function FamilyHome() {
  const { supabase, familyId, familyName, canEdit, role } = await requireFamily();
  const { data: people } = await supabase.from("people").select("id, full_name, relationship, home_country, records(count)")
    .eq("family_id", familyId).order("created_at");

  return (
    <>
      <section className="stack">
        <p className="eyebrow">Your family, in one place</p>
        <h1>{familyName}</h1>
        <p className="muted small">{people?.length ?? 0} people · you are the {role}</p>
      </section>

      <section className="section stack">
        {(people ?? []).map((p) => {
          const count = (p.records as unknown as { count: number }[])?.[0]?.count ?? 0;
          return (
            <Link key={p.id} href={`/app/person/${p.id}`} className="card row">
              <span className="avatar">{initials(p.full_name)}</span>
              <div style={{ flex: 1 }}>
                <h3>{p.full_name}</h3>
                <p className="tiny muted">{[p.relationship, p.home_country].filter(Boolean).join(" · ") || "Family member"} · {count} records</p>
              </div>
              <ChevronRight size={18} color="var(--muted)" />
            </Link>
          );
        })}
        {!people?.length && <p className="muted small">No one added yet. Start with the person whose records you have to hand.</p>}
      </section>

      {canEdit && (
        <details className="section card">
          <summary className="row" style={{ fontWeight: 600, color: "var(--sage)" }}><Plus size={18} />Add a family member</summary>
          <form action={addPerson} className="stack" style={{ marginTop: 14 }}>
            <label className="field"><span>Full name</span><input name="full_name" required /></label>
            <div className="grid2">
              <label className="field"><span>Relationship</span><input name="relationship" placeholder="e.g. Daughter" /></label>
              <label className="field"><span>Date of birth</span><input name="birth_date" type="date" /></label>
            </div>
            <label className="field"><span>Country they live in</span><input name="home_country" placeholder="e.g. Egypt" /></label>
            <button className="btn full">Add</button>
          </form>
        </details>
      )}
      <p className="tiny muted section">SEEN organises your family&apos;s own records. It does not diagnose or give medical advice.</p>
    </>
  );
}
