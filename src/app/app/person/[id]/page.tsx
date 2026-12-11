import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, Paperclip, Trash2, Plus, ShieldAlert, Ruler } from "lucide-react";
import { requireFamily, RECORD_TYPES, typeLabel, initials } from "@/lib/family";
import { SPECIALTY_GROUPS, ageInYears, ageLabel, pregnancyProgress } from "@/lib/constants";
import { addRecord, deleteRecord, addMedication, addCondition, addAllergy, removeItem, startPregnancy, addGrowth } from "../../actions";

export default async function PersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string; specialty?: string; country?: string; saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const { type = "all", specialty, country, saved, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();

  const { data: person } = await supabase.from("people").select("*").eq("id", id).maybeSingle();
  if (!person) notFound();

  let q = supabase.from("records").select("*").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false });
  if (type !== "all") q = q.eq("type", type);
  if (specialty) q = q.eq("specialty", specialty);
  if (country) q = q.eq("country", country);
  const [{ data: records }, { data: meds }, { data: conditions }, { data: allergies }, { data: allRecs }, { data: doctors }, { data: pregnancies }, { data: growth }] = await Promise.all([
    q,
    supabase.from("medications").select("*").eq("person_id", id).order("created_at"),
    supabase.from("conditions").select("*").eq("person_id", id).order("created_at"),
    supabase.from("allergies").select("*").eq("person_id", id).order("created_at"),
    supabase.from("records").select("specialty, country").eq("person_id", id),
    supabase.from("doctors").select("id, name, specialty").order("name"),
    supabase.from("pregnancies").select("id, due_date").eq("person_id", id).eq("status", "active"),
    supabase.from("growth_measurements").select("*").eq("person_id", id).order("measured_on", { ascending: false }),
  ]);
  const usedSpecialties = Array.from(new Set((allRecs ?? []).map((r) => r.specialty).filter(Boolean))) as string[];
  const usedCountries = Array.from(new Set((allRecs ?? []).map((r) => r.country).filter(Boolean))) as string[];
  const age = ageInYears(person.birth_date);
  const isChild = age !== null && age < 18;
  const activePregnancy = (pregnancies ?? [])[0];
  const filterHref = (k: string, v?: string) => {
    const sp = new URLSearchParams();
    if (type !== "all") sp.set("type", type);
    if (specialty && k !== "specialty") sp.set("specialty", specialty);
    if (country && k !== "country") sp.set("country", country);
    if (v) sp.set(k, v);
    const qs = sp.toString();
    return `/app/person/${id}${qs ? "?" + qs : ""}`;
  };

  // Short-lived signed links so original documents stay private
  const files = (records ?? []).filter((r) => r.file_path).map((r) => r.file_path as string);
  const signed: Record<string, string> = {};
  if (files.length) {
    const { data } = await supabase.storage.from("records").createSignedUrls(files, 600);
    data?.forEach((s) => { if (s.path && s.signedUrl) signed[s.path] = s.signedUrl; });
  }

  const removeBtn = (table: string, itemId: string) =>
    canEdit ? (
      <form action={removeItem}>
        <input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={itemId} />
        <input type="hidden" name="person_id" value={id} />
        <button className="btn ghost" aria-label="Remove"><Trash2 size={14} /></button>
      </form>
    ) : null;

  return (
    <>
      <Link href="/app" className="small muted">← Home</Link>
      <section className="row" style={{ marginTop: 14 }}>
        <span className="avatar">{initials(person.full_name)}</span>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 24 }}>{person.full_name}</h1>
          <p className="tiny muted">{[person.relationship, ageLabel(person.birth_date), person.home_country, person.blood_type && `Blood ${person.blood_type}`].filter(Boolean).join(" · ")}</p>
        </div>
      </section>
      <div className="row section">
        <Link href={`/app/person/${id}/summary`} className="btn" style={{ flex: 1 }}><FileText size={18} />Doctor summary</Link>
        <Link href={`/app/person/${id}/emergency`} className="btn secondary" style={{ flex: 1 }}><ShieldAlert size={18} color="var(--danger)" />Emergency card</Link>
      </div>

      {/* Pregnancy */}
      <div id="pregnancy">
        {activePregnancy ? (() => {
          const { week, trimester, daysLeft } = pregnancyProgress(activePregnancy.due_date);
          return (
            <Link href={`/app/person/${id}/pregnancy?id=${activePregnancy.id}`} className="card module-card section" style={{ display: "block" }}>
              <span className="eyebrow">🤰 Pregnancy</span>
              <h3 style={{ marginTop: 6 }}>Week {week} · Trimester {trimester} · {daysLeft > 0 ? `${daysLeft} days to go` : "due date reached"}</h3>
              <div className="progress" style={{ marginTop: 8 }}><span style={{ width: `${Math.min(100, (week / 40) * 100)}%` }} /></div>
            </Link>
          );
        })() : canEdit && person.sex !== "male" && !isChild ? (
          <details className="card section">
            <summary className="small" style={{ color: "var(--sage)", fontWeight: 600 }}>🤰 Start a pregnancy tracker</summary>
            <form action={startPregnancy} className="row" style={{ marginTop: 10 }}>
              <input type="hidden" name="person_id" value={id} />
              <label className="field" style={{ flex: 1 }}><span>Due date</span><input type="date" name="due_date" required /></label>
              <button className="btn" style={{ alignSelf: "flex-end" }}>Start</button>
            </form>
          </details>
        ) : null}
      </div>

      {/* Growth (children) */}
      {isChild && (
        <section id="growth" className="card section stack">
          <h3 className="row"><Ruler size={18} /> Growth</h3>
          {(growth ?? []).length ? (
            <table className="small" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr className="tiny muted" style={{ textAlign: "left" }}><th>Date</th><th>Weight (kg)</th><th>Height (cm)</th><th>Head (cm)</th></tr></thead>
              <tbody>{(growth ?? []).map((g) => (
                <tr key={g.id} style={{ borderTop: "1px solid var(--line)" }}><td style={{ padding: "6px 0" }}>{g.measured_on}</td><td>{g.weight_kg ?? "–"}</td><td>{g.height_cm ?? "–"}</td><td>{g.head_cm ?? "–"}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="tiny muted">No measurements yet.</p>}
          {canEdit && (
            <details><summary className="small" style={{ color: "var(--sage)" }}>+ Add measurement</summary>
              <form action={addGrowth} className="stack" style={{ marginTop: 10 }}>
                <input type="hidden" name="person_id" value={id} />
                <div className="grid2">
                  <label className="field"><span>Date</span><input type="date" name="measured_on" required /></label>
                  <label className="field"><span>Weight (kg)</span><input name="weight_kg" inputMode="decimal" /></label>
                  <label className="field"><span>Height (cm)</span><input name="height_cm" inputMode="decimal" /></label>
                  <label className="field"><span>Head (cm)</span><input name="head_cm" inputMode="decimal" /></label>
                </div>
                <button className="btn secondary">Save measurement</button>
              </form>
            </details>
          )}
          <p className="tiny muted">Vaccines and check-ups go in the timeline below (type: Vaccine / Doctor visit).</p>
        </section>
      )}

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
              {removeBtn("medications", m.id)}
            </div>
          ))}
          {!meds?.length && <p className="tiny muted">None added.</p>}
          {canEdit && (
            <details><summary className="small" style={{ color: "var(--sage)" }}>+ Add medicine</summary>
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
            <div key={c.id} className="row between small"><span>{c.name}{c.since && <span className="muted"> · since {c.since}</span>}</span>{removeBtn("conditions", c.id)}</div>
          ))}
          {!conditions?.length && <p className="tiny muted">None added.</p>}
          {canEdit && (
            <details><summary className="small" style={{ color: "var(--sage)" }}>+ Add condition</summary>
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
            <div key={a.id} className="row between small"><span>{a.substance}{a.reaction && <span className="muted"> · {a.reaction}</span>}</span>{removeBtn("allergies", a.id)}</div>
          ))}
          {!allergies?.length && <p className="tiny muted">None added.</p>}
          {canEdit && (
            <details><summary className="small" style={{ color: "var(--sage)" }}>+ Add allergy</summary>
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
        <details id="add" className="section card">
          <summary className="row" style={{ fontWeight: 600, color: "var(--sage)" }}><Plus size={18} />Add a record</summary>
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
            <div className="grid2">
              <label className="field"><span>Specialty</span>
                <select name="specialty" defaultValue="">
                  <option value="">Not sure</option>
                  {SPECIALTY_GROUPS.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((i) => <option key={i} value={i}>{i}</option>)}</optgroup>)}
                </select>
              </label>
              <label className="field"><span>Doctor</span>
                <select name="doctor_id" defaultValue="">
                  <option value="">—</option>
                  {(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}{d.specialty ? ` · ${d.specialty}` : ""}</option>)}
                </select>
              </label>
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
          <Link href={`/app/person/${id}`} className={type === "all" && !specialty && !country ? "on" : ""}>All</Link>
          {RECORD_TYPES.map((t) => (
            <Link key={t.value} href={`/app/person/${id}?type=${t.value}`} className={type === t.value ? "on" : ""}>{t.label}</Link>
          ))}
        </div>
        {usedSpecialties.length > 0 && (
          <div className="filters">
            <Link href={filterHref("specialty")} className={!specialty ? "on" : ""}>All specialties</Link>
            {usedSpecialties.map((sp) => <Link key={sp} href={filterHref("specialty", sp)} className={specialty === sp ? "on" : ""}>{sp}</Link>)}
          </div>
        )}
        {usedCountries.length > 1 && (
          <div className="filters">
            <Link href={filterHref("country")} className={!country ? "on" : ""}>All countries</Link>
            {usedCountries.map((c) => <Link key={c} href={filterHref("country", c)} className={country === c ? "on" : ""}>{c}</Link>)}
          </div>
        )}
        <div className="timeline">
          {(records ?? []).map((r) => (
            <div key={r.id} className="item card">
              <div className="row between">
                <span className="row" style={{ gap: 6 }}><span className="chip">{typeLabel(r.type)}</span>{r.specialty && <span className="chip" style={{ background: "var(--lavender-soft)" }}>{r.specialty}</span>}</span>
                <span className="tiny muted">{r.record_date ?? "No date"}</span>
              </div>
              <h3 style={{ marginTop: 8 }}>{r.title}</h3>
              {r.notes && <p className="small" style={{ marginTop: 4, whiteSpace: "pre-wrap" }}>{r.notes}</p>}
              <p className="tiny muted" style={{ marginTop: 6 }}>{[r.provider, r.country, r.original_language && `Original in ${r.original_language}`].filter(Boolean).join(" · ")}</p>
              <div className="row between" style={{ marginTop: 6 }}>
                {r.file_path && signed[r.file_path] ? (
                  <a href={signed[r.file_path]} target="_blank" rel="noreferrer" className="small" style={{ color: "var(--sage)" }}><Paperclip size={13} /> Original document</a>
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
