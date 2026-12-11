import { Trash2, Phone } from "lucide-react";
import { requireFamily } from "@/lib/family";
import { SPECIALTY_GROUPS } from "@/lib/constants";
import { addDoctor, deleteDoctor } from "../actions";

export default async function Doctors({ searchParams }: { searchParams: Promise<{ specialty?: string }> }) {
  const { specialty } = await searchParams;
  const { supabase, familyId, canEdit } = await requireFamily();
  const { data: doctors } = await supabase.from("doctors").select("*").eq("family_id", familyId).order("specialty").order("name");
  const list = (doctors ?? []).filter((d) => !specialty || d.specialty === specialty);
  const groups = SPECIALTY_GROUPS.map((g) => ({ ...g, docs: list.filter((d) => g.items.includes(d.specialty ?? "")) })).filter((g) => g.docs.length);
  const other = list.filter((d) => !d.specialty);
  const used = Array.from(new Set((doctors ?? []).map((d) => d.specialty).filter(Boolean))) as string[];

  const card = (d: (typeof list)[number]) => (
    <div key={d.id} className="card row between">
      <div>
        <h3>{d.name}</h3>
        <p className="tiny muted">{[d.specialty, d.clinic, d.country].filter(Boolean).join(" · ")}</p>
        {d.phone && <a href={`tel:${d.phone}`} className="small" style={{ color: "var(--sage)" }}><Phone size={12} /> {d.phone}</a>}
      </div>
      {canEdit && <form action={deleteDoctor}><input type="hidden" name="id" value={d.id} /><button className="btn ghost" aria-label="Remove doctor"><Trash2 size={14} /></button></form>}
    </div>
  );

  return (
    <>
      <p className="eyebrow">Care team</p>
      <h1 style={{ marginTop: 8 }}>My doctors</h1>
      <p className="muted small">Your family&apos;s doctors by specialty. Link them to records so every visit has a name.</p>

      {used.length > 1 && (
        <div className="filters section">
          <a href="/app/doctors" className={!specialty ? "on" : ""}>All</a>
          {used.map((s) => <a key={s} href={`/app/doctors?specialty=${encodeURIComponent(s)}`} className={specialty === s ? "on" : ""}>{s}</a>)}
        </div>
      )}

      <section className="section stack">
        {groups.map((g) => (
          <div key={g.group} className="stack">
            <p className="eyebrow">{g.group}</p>
            {g.docs.map(card)}
          </div>
        ))}
        {other.length > 0 && <div className="stack"><p className="eyebrow">No specialty</p>{other.map(card)}</div>}
        {!list.length && <p className="small muted">No doctors added yet.</p>}
      </section>

      {canEdit && (
        <details className="section card" open={!list.length}>
          <summary style={{ fontWeight: 600, color: "var(--sage)" }}>+ Add a doctor</summary>
          <form action={addDoctor} className="stack" style={{ marginTop: 12 }}>
            <label className="field"><span>Name</span><input name="name" placeholder="e.g. Dr Sara Ali" required /></label>
            <label className="field"><span>Specialty</span>
              <select name="specialty" defaultValue="">
                <option value="">Choose…</option>
                {SPECIALTY_GROUPS.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((i) => <option key={i} value={i}>{i}</option>)}</optgroup>)}
              </select>
            </label>
            <div className="grid2">
              <label className="field"><span>Clinic or hospital</span><input name="clinic" /></label>
              <label className="field"><span>Country</span><input name="country" /></label>
            </div>
            <label className="field"><span>Phone</span><input name="phone" type="tel" /></label>
            <button className="btn full">Save doctor</button>
          </form>
        </details>
      )}
    </>
  );
}
