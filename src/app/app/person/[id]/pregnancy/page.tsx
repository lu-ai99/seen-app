import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFamily, RECORD_TYPES, typeLabel } from "@/lib/family";
import { pregnancyProgress, trimesterOf } from "@/lib/constants";
import { addPregnancyRecord, recordBirth } from "../../../actions";

const TRIMESTERS = [
  { n: 1, label: "First trimester", weeks: "Weeks 1–13", typical: "Booking visit, dating scan, first blood tests" },
  { n: 2, label: "Second trimester", weeks: "Weeks 14–27", typical: "Anomaly scan, glucose test" },
  { n: 3, label: "Third trimester", weeks: "Weeks 28–40", typical: "Growth scans, regular check-ups, birth plan" },
];

export default async function PregnancyPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ id?: string; error?: string }>;
}) {
  const { id } = await params;
  const { id: pregnancyId, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();

  const { data: person } = await supabase.from("people").select("id, full_name, home_country").eq("id", id).maybeSingle();
  if (!person) notFound();
  let pq = supabase.from("pregnancies").select("*").eq("person_id", id).order("created_at", { ascending: false }).limit(1);
  if (pregnancyId) pq = supabase.from("pregnancies").select("*").eq("id", pregnancyId).limit(1);
  const { data: pgs } = await pq;
  const pg = pgs?.[0];
  if (!pg) notFound();

  const { data: records } = await supabase.from("records").select("*").eq("pregnancy_id", pg.id).order("record_date", { ascending: true, nullsFirst: false });
  const { week, trimester, daysLeft } = pregnancyProgress(pg.due_date);
  const active = pg.status === "active";

  return (
    <>
      <Link href={`/app/person/${id}`} className="small muted">← {person.full_name}</Link>
      <section className="hero stack" style={{ marginTop: 14 }}>
        <p className="eyebrow">🤰 Pregnancy tracker</p>
        {active ? (
          <>
            <h1 style={{ fontSize: 32 }}>Week {week}</h1>
            <p>Trimester {trimester} · {daysLeft > 0 ? `${daysLeft} days to go` : "due date reached"} · due {pg.due_date}</p>
            <div className="progress" style={{ background: "rgba(250,249,246,.2)" }}><span style={{ width: `${Math.min(100, (week / 40) * 100)}%`, background: "var(--lavender)" }} /></div>
          </>
        ) : (
          <h1 style={{ fontSize: 28 }}>{pg.status === "born" ? "Baby born 🎉" : "Pregnancy record"}</h1>
        )}
      </section>
      {error && <p className="alert section">{error}</p>}

      <section className="section stack">
        {TRIMESTERS.map((t) => {
          const items = (records ?? []).filter((r) => trimesterOf(r.record_date, pg.due_date) === t.n);
          const current = active && t.n === trimester;
          return (
            <div key={t.n} className="card stack" style={current ? { borderColor: "var(--sage)", borderWidth: 2 } : undefined}>
              <div className="row between"><h3>{t.label}</h3><span className="tiny muted">{t.weeks}</span></div>
              {items.map((r) => (
                <div key={r.id} className="small" style={{ borderTop: "1px solid var(--line)", paddingTop: 8 }}>
                  <span className="chip">{typeLabel(r.type)}</span> <strong>{r.title}</strong> <span className="muted tiny">· {r.record_date ?? "no date"}</span>
                  {r.notes && <p className="tiny" style={{ marginTop: 4 }}>{r.notes}</p>}
                </div>
              ))}
              {!items.length && <p className="tiny muted">Usually includes: {t.typical}.</p>}
            </div>
          );
        })}
        {(records ?? []).some((r) => !r.record_date) && <p className="tiny muted">Records without a date aren&apos;t placed in a trimester.</p>}
      </section>

      {canEdit && active && (
        <details className="section card" open={!records?.length}>
          <summary style={{ fontWeight: 600, color: "var(--sage)" }}>+ Add a scan, test or visit</summary>
          <form action={addPregnancyRecord} className="stack" style={{ marginTop: 12 }}>
            <input type="hidden" name="person_id" value={id} /><input type="hidden" name="pregnancy_id" value={pg.id} />
            <div className="grid2">
              <label className="field"><span>Type</span>
                <select name="type" defaultValue="imaging">{RECORD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
              </label>
              <label className="field"><span>Date</span><input type="date" name="record_date" required /></label>
            </div>
            <label className="field"><span>Title</span><input name="title" placeholder="e.g. Anomaly scan" required /></label>
            <label className="field"><span>Doctor or clinic</span><input name="provider" /></label>
            <label className="field"><span>Notes</span><textarea name="notes" placeholder="e.g. Baby's growth normal, next scan at 32 weeks" /></label>
            <button className="btn full">Save</button>
          </form>
        </details>
      )}

      {canEdit && active && (
        <details className="section card warm">
          <summary style={{ fontWeight: 600, color: "var(--forest)" }}>👶 The baby has arrived</summary>
          <p className="tiny muted" style={{ marginTop: 8 }}>This creates the baby&apos;s own profile with the birth details, and keeps this pregnancy record.</p>
          <form action={recordBirth} className="stack" style={{ marginTop: 12 }}>
            <input type="hidden" name="person_id" value={id} /><input type="hidden" name="pregnancy_id" value={pg.id} />
            <input type="hidden" name="country" value={person.home_country ?? ""} />
            <div className="grid2">
              <label className="field"><span>Baby&apos;s name</span><input name="baby_name" required /></label>
              <label className="field"><span>Date of birth</span><input type="date" name="birth_date" required /></label>
              <label className="field"><span>Sex</span><select name="sex" defaultValue=""><option value="">—</option><option value="female">Girl</option><option value="male">Boy</option></select></label>
              <label className="field"><span>Hospital</span><input name="hospital" /></label>
              <label className="field"><span>Birth weight (kg)</span><input name="birth_weight" inputMode="decimal" /></label>
              <label className="field"><span>Length (cm)</span><input name="birth_length" inputMode="decimal" /></label>
            </div>
            <label className="field"><span>Birth notes</span><textarea name="birth_notes" placeholder="e.g. Natural birth, 39 weeks" /></label>
            <button className="btn full">Create baby&apos;s profile</button>
          </form>
        </details>
      )}
      {pg.status === "born" && pg.baby_person_id && (
        <Link href={`/app/person/${pg.baby_person_id}`} className="btn full section">Open the baby&apos;s profile</Link>
      )}
      <p className="tiny muted section">SEEN keeps your pregnancy records organised. It doesn&apos;t give medical advice; always follow your doctor or midwife.</p>
    </>
  );
}
