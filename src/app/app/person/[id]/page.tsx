import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Paperclip, Trash2, Plus } from "lucide-react";
import { requireFamily, RECORD_TYPES, typeLabel, initials } from "@/lib/family";
import { addRecord, deleteRecord, addMedication, addCondition, addAllergy, removeItem } from "../../actions";

export default async function PersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string; saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const { type = "all", saved, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();

  const { data: person } = await supabase.from("people").select("*").eq("id", id).maybeSingle();
  if (!person) notFound();

  let q = supabase.from("records").select("*").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false });
  if (type !== "all") q = q.eq("type", type);
  const [{ data: records }, { data: meds }, { data: conditions }, { data: allergies }] = await Promise.all([
    q,
    supabase.from("medications").select("*").eq("person_id", id).order("created_at"),
    supabase.from("conditions").select("*").eq("person_id", id).order("created_at"),
    supabase.from("allergies").select("*").eq("person_id", id).order("created_at"),
  ]);

  // Short-lived signed links so original documents stay private
  const files = (records ?? []).filter((r) => r.file_path).map((r) => r.file_path as string);
  const signed: Record<string, string> = {};
  if (files.length) {
    const { data } = await supabase.storage.from("records").createSignedUrls(files, 600);
    data?.forEach((s) => { if (s.path && s.signedUrl) signed[s.path] = s.signedUrl; });
  }

  const RemoveBtn = ({ table, itemId }: { table: string; itemId: string }) =>
    canEdit ? (
      <form action={removeItem}>
        <input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={itemId} />
        <input type="hidden" name="person_id" value={id} />
        <button className="btn ghost" aria-label="Remove"><Trash2 size={14} /></button>
      </form>
    ) : null;

  return (
    <>
      <Link href="/app" className="small muted">← Family</Link>
      <section className="row" style={{ marginTop: 14 }}>
        <span className="avatar">{initials(person.full_name)}</span>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 24 }}>{person.full_name}</h1>
          <p className="tiny muted">{[person.relationship, person.birth_date && `Born ${person.birth_date}`, person.home_country].filter(Boolean).join(" · ")}</p>
        </div>
      </section>
      <Link href={`/app/person/${id}/summary`} className="btn full section"><FileText size={18} />Prepare for doctor visit</Link>

      {saved && <p className="success section">Record saved.</p>}
      {error && <p className="alert section">{error}</p>}

      {/* Health basics */}
      <section className="section grid2" style={{ gridTemplateColumns: "1fr" }}>
        <div className="card stack">
          <h3>Current medicines</h3>
          {(meds ?? []).map((m) => (
            <div key={m.id} className="row between small">
              <div>
                <strong>{m.local_name}</strong>{m.strength && ` ${m.strength}`}{m.country && <span className="muted"> · {m.country}</span>}
                {m.generic_name && <div className="tiny muted">Generic: {m.generic_name} (confirm with your pharmacist)</div>}
              </div>
              <RemoveBtn table="medications" itemId={m.id} />
            </div>
          ))}
          {!meds?.length && <p className="tiny muted">None added.</p>}
          {canEdit && (
            <details><summary className="small" style={{ color: "var(--teal)" }}>+ Add medicine</summary>
              <form action={addMedication} className="stack" style={{ marginTop: 10 }}>
                <input type="hidden" name="person_id" value={id} />
                <div className="grid2">
                  <input name="local_name" placeholder="Name on the box (e.g. Glucophage)" required />
                  <input name="strength" placeholder="Strength (e.g. 850 mg)" />
                  <input name="generic_name" placeholder="Generic name (e.g. Metformin)" />
                  <input name="country" placeholder="Country" />
                </div>
                <button className="btn secondary">Save medicine</button>
              </form>
            </details>
          )}
        </div>

        <div className="card stack">
          <h3>Conditions</h3>
          {(conditions ?? []).map((c) => (
            <div key={c.id} className="row between small"><span>{c.name}{c.since && <span className="muted"> · since {c.since}</span>}</span><RemoveBtn table="conditions" itemId={c.id} /></div>
          ))}
          {!conditions?.length && <p className="tiny muted">None added.</p>}
          {canEdit && (
            <details><summary className="small" style={{ color: "var(--teal)" }}>+ Add condition</summary>
              <form action={addCondition} className="grid2" style={{ marginTop: 10 }}>
                <input type="hidden" name="person_id" value={id} />
                <input name="name" placeholder="e.g. Asthma" required />
                <input name="since" placeholder="Since (e.g. 2019)" />
                <button className="btn secondary">Save</button>
              </form>
            </details>
          )}
        </div>

        <div className="card stack">
          <h3>Allergies</h3>
          {(allergies ?? []).map((a) => (
            <div key={a.id} className="row between small"><span>{a.substance}{a.reaction && <span className="muted"> · {a.reaction}</span>}</span><RemoveBtn table="allergies" itemId={a.id} /></div>
          ))}
          {!allergies?.length && <p className="tiny muted">None added.</p>}
          {canEdit && (
            <details><summary className="small" style={{ color: "var(--teal)" }}>+ Add allergy</summary>
              <form action={addAllergy} className="grid2" style={{ marginTop: 10 }}>
                <input type="hidden" name="person_id" value={id} />
                <input name="substance" placeholder="e.g. Penicillin" required />
                <input name="reaction" placeholder="Reaction (e.g. rash)" />
                <button className="btn secondary">Save</button>
              </form>
            </details>
          )}
        </div>
      </section>

      {/* Add a record */}
      {canEdit && (
        <details className="section card">
          <summary className="row" style={{ fontWeight: 600, color: "var(--teal)" }}><Plus size={18} />Add a record</summary>
          <form action={addRecord} className="stack" style={{ marginTop: 14 }}>
            <input type="hidden" name="person_id" value={id} />
            <div className="grid2">
              <label className="field"><span>Type</span>
                <select name="type" defaultValue="lab">{RECORD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
              </label>
              <label className="field"><span>Date</span><input type="date" name="record_date" /></label>
            </div>
            <label className="field"><span>Title</span><input name="title" placeholder="e.g. Diabetes blood test" required /></label>
            <div className="grid2">
              <label className="field"><span>Clinic, lab or doctor</span><input name="provider" /></label>
              <label className="field"><span>Country</span><input name="country" /></label>
            </div>
            <label className="field"><span>Original language</span><input name="original_language" placeholder="e.g. Arabic" /></label>
            <label className="field"><span>Key details (results, doses, notes)</span><textarea name="notes" placeholder="e.g. HbA1c 7.8%, fasting glucose 142 mg/dL" /></label>
            <label className="field"><span>Photo or PDF of the original (optional, max 10 MB)</span><input type="file" name="file" accept="image/*,application/pdf" /></label>
            <button className="btn full">Save record</button>
          </form>
        </details>
      )}

      {/* Timeline */}
      <section className="section stack">
        <h2>Health timeline</h2>
        <div className="filters">
          <Link href={`/app/person/${id}`} className={type === "all" ? "on" : ""}>All</Link>
          {RECORD_TYPES.map((t) => (
            <Link key={t.value} href={`/app/person/${id}?type=${t.value}`} className={type === t.value ? "on" : ""}>{t.label}</Link>
          ))}
        </div>
        <div className="timeline">
          {(records ?? []).map((r) => (
            <div key={r.id} className="item card">
              <div className="row between">
                <span className="chip">{typeLabel(r.type)}</span>
                <span className="tiny muted">{r.record_date ?? "No date"}</span>
              </div>
              <h3 style={{ marginTop: 8 }}>{r.title}</h3>
              {r.notes && <p className="small" style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>{r.notes}</p>}
              <p className="tiny muted" style={{ marginTop: 6 }}>{[r.provider, r.country, r.original_language && `Original in ${r.original_language}`].filter(Boolean).join(" · ")}</p>
              <div className="row between" style={{ marginTop: 6 }}>
                {r.file_path && signed[r.file_path] ? (
                  <a href={signed[r.file_path]} target="_blank" rel="noreferrer" className="small" style={{ color: "var(--teal)" }}><Paperclip size={13} /> Original document</a>
                ) : <span />}
                {canEdit && (
                  <form action={deleteRecord}>
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="person_id" value={id} />
                    <button className="btn ghost tiny" aria-label="Delete record"><Trash2 size={14} /></button>
                  </form>
                )}
              </div>
            </div>
          ))}
          {!records?.length && <p className="small muted">No records yet.</p>}
        </div>
      </section>
    </>
  );
}
