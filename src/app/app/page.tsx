import Link from "next/link";
import { ChevronRight, Plus, FileText, ShieldAlert, Stethoscope, Baby, Plane, HeartPulse } from "lucide-react";
import { requireFamily, initials } from "@/lib/family";
import { pregnancyProgress, ageInYears, ageLabel, MODULES } from "@/lib/constants";
import { addPerson } from "./actions";

type Person = { id: string; full_name: string; relationship: string | null; home_country: string | null; birth_date: string | null; is_self: boolean; records: { count: number }[] };

export default async function Home() {
  const { supabase, familyId, familyName, canEdit, role, profile } = await requireFamily();

  const [{ data: peopleData }, { data: pregnancies }, { data: growth }] = await Promise.all([
    supabase.from("people").select("id, full_name, relationship, home_country, birth_date, is_self, records(count)").eq("family_id", familyId).order("created_at"),
    supabase.from("pregnancies").select("id, person_id, due_date").eq("family_id", familyId).eq("status", "active"),
    supabase.from("growth_measurements").select("person_id, measured_on, weight_kg, height_cm").eq("family_id", familyId).order("measured_on", { ascending: false }),
  ]);
  const people = (peopleData ?? []) as unknown as Person[];
  const me = people.find((p) => p.is_self) ?? people[0];
  const children = people.filter((p) => { const a = ageInYears(p.birth_date); return a !== null && a < 6; });
  const has = (m: string) => profile.modules.includes(m);
  const firstName = (profile.displayName ?? me?.full_name ?? "").split(" ")[0];
  const personal = profile.mode === "personal";

  return (
    <>
      <section className="stack">
        <p className="eyebrow">{personal ? "Your health, in one place" : "Your family, in one place"}</p>
        <h1>{firstName ? `Hi ${firstName}` : familyName}</h1>
        <p className="muted small">{personal ? familyName : `${familyName} · ${people.length} ${people.length === 1 ? "person" : "people"} · you are the ${role}`}</p>
      </section>

      {/* Pregnancy */}
      {(pregnancies ?? []).map((pg) => {
        const p = people.find((x) => x.id === pg.person_id);
        const { week, trimester, daysLeft } = pregnancyProgress(pg.due_date);
        return (
          <Link key={pg.id} href={`/app/person/${pg.person_id}/pregnancy?id=${pg.id}`} className="card module-card section stack" style={{ display: "block" }}>
            <div className="row between"><span className="eyebrow">🤰 Pregnancy{p && !p.is_self ? ` · ${p.full_name}` : ""}</span><ChevronRight size={18} /></div>
            <h2 style={{ marginTop: 6 }}>Week {week} · Trimester {trimester}</h2>
            <div className="progress" style={{ marginTop: 10 }}><span style={{ width: `${Math.min(100, (week / 40) * 100)}%` }} /></div>
            <p className="small muted" style={{ marginTop: 8 }}>{daysLeft > 0 ? `${daysLeft} days to go · due ${pg.due_date}` : `Due date ${pg.due_date} reached`}</p>
          </Link>
        );
      })}
      {has("pregnancy") && !(pregnancies ?? []).length && me && canEdit && (
        <Link href={`/app/person/${me.id}#pregnancy`} className="card module-card section row" style={{ display: "flex" }}>
          <span style={{ fontSize: 24 }}>🤰</span><div style={{ flex: 1 }}><h3>Start your pregnancy tracker</h3><p className="tiny muted">Add your due date to see your week and keep scans and tests by trimester.</p></div><ChevronRight size={18} />
        </Link>
      )}

      {/* Babies and young children */}
      {(has("baby") || children.length > 0) && (
        <section className="section stack">
          <h2 className="row"><Baby size={20} /> Little ones</h2>
          {children.map((c) => {
            const g = (growth ?? []).find((x) => x.person_id === c.id);
            return (
              <Link key={c.id} href={`/app/person/${c.id}#growth`} className="card module-card lav row" style={{ display: "flex" }}>
                <span className="avatar">{initials(c.full_name)}</span>
                <div style={{ flex: 1 }}>
                  <h3>{c.full_name}</h3>
                  <p className="tiny muted">{ageLabel(c.birth_date)}{g ? ` · last measured ${g.measured_on}: ${g.weight_kg ?? "–"} kg, ${g.height_cm ?? "–"} cm` : " · no growth entries yet"}</p>
                </div>
                <ChevronRight size={18} />
              </Link>
            );
          })}
          {!children.length && <p className="small muted">Add your baby or child below to track growth, vaccines and check-ups.</p>}
        </section>
      )}

      {/* Quick actions */}
      {me && (
        <section className="section tile-grid">
          <Link href={`/app/person/${me.id}#add`} className="tile"><Plus size={20} color="var(--sage)" /><strong className="small">Add a record</strong></Link>
          <Link href={`/app/person/${me.id}/summary`} className="tile"><FileText size={20} color="var(--sage)" /><strong className="small">Doctor summary</strong></Link>
          <Link href={`/app/person/${me.id}/emergency`} className="tile"><ShieldAlert size={20} color="var(--danger)" /><strong className="small">{has("travel") ? "Emergency & travel card" : "Emergency card"}</strong></Link>
          <Link href="/app/doctors" className="tile"><Stethoscope size={20} color="var(--sage)" /><strong className="small">My doctors</strong></Link>
        </section>
      )}

      {has("travel") && me && (
        <Link href={`/app/person/${me.id}/emergency`} className="card section row" style={{ display: "flex" }}>
          <Plane size={22} color="var(--sage)" /><div style={{ flex: 1 }}><h3>Travelling?</h3><p className="tiny muted">Keep your emergency card ready and filter your records by country.</p></div><ChevronRight size={18} />
        </Link>
      )}
      {has("chronic") && me && (
        <Link href={`/app/person/${me.id}`} className="card section row" style={{ display: "flex" }}>
          <HeartPulse size={22} color="var(--sage)" /><div style={{ flex: 1 }}><h3>Long-term care</h3><p className="tiny muted">Filter your timeline by specialty to see one condition&apos;s history across doctors.</p></div><ChevronRight size={18} />
        </Link>
      )}

      {/* People */}
      <section className="section stack">
        <h2>{personal && people.length <= 1 ? "Your record" : "People"}</h2>
        {people.map((p) => (
          <Link key={p.id} href={`/app/person/${p.id}`} className="card row">
            <span className="avatar">{initials(p.full_name)}</span>
            <div style={{ flex: 1 }}>
              <h3>{p.full_name}{p.is_self ? " (you)" : ""}</h3>
              <p className="tiny muted">{[p.relationship, ageLabel(p.birth_date), p.home_country].filter(Boolean).join(" · ") || "Family member"} · {p.records?.[0]?.count ?? 0} records</p>
            </div>
            <ChevronRight size={18} color="var(--muted)" />
          </Link>
        ))}
        {!people.length && <p className="muted small">No one added yet.</p>}
      </section>

      {canEdit && (
        <details className="section card">
          <summary className="row" style={{ fontWeight: 600, color: "var(--sage)" }}><Plus size={18} />{personal ? "Add a family member" : "Add someone"}</summary>
          <form action={addPerson} className="stack" style={{ marginTop: 14 }}>
            <label className="field"><span>Full name</span><input name="full_name" required /></label>
            <div className="grid2">
              <label className="field"><span>Relationship</span><input name="relationship" placeholder="e.g. Daughter, Mother" /></label>
              <label className="field"><span>Date of birth</span><input name="birth_date" type="date" /></label>
            </div>
            <label className="field"><span>Country they live in</span><input name="home_country" placeholder="e.g. Egypt" /></label>
            <button className="btn full">Add</button>
          </form>
        </details>
      )}

      {!profile.modules.length && (
        <Link href="/app/settings" className="card warm section small" style={{ display: "block" }}>
          Tip: switch on sections like {MODULES.slice(0, 3).map((m) => m.label.toLowerCase()).join(", ")} in <strong>Settings</strong>.
        </Link>
      )}
      <p className="tiny muted section">SEEN organises your own records. It does not diagnose or give medical advice.</p>
    </>
  );
}
