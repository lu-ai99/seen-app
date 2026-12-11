import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Link2 } from "lucide-react";
import { requireFamily } from "@/lib/family";
import { BLOOD_TYPES, ageLabel } from "@/lib/constants";
import { EmergencyCard } from "@/components/EmergencyCard";
import { PrintButton } from "@/components/PrintButton";
import { updateEmergency, createEmergencyLink } from "../../../actions";

export default async function EmergencyPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ token?: string; saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const { token, saved, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();
  const { data: person } = await supabase.from("people").select("*").eq("id", id).maybeSingle();
  if (!person) notFound();
  const [{ data: conditions }, { data: allergies }, { data: medications }] = await Promise.all([
    supabase.from("conditions").select("name").eq("person_id", id),
    supabase.from("allergies").select("substance, reaction").eq("person_id", id),
    supabase.from("medications").select("local_name, generic_name, strength").eq("person_id", id).eq("is_current", true),
  ]);
  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <>
      <div className="no-print">
        <Link href={`/app/person/${id}`} className="small muted">← {person.full_name}</Link>
        <h1 style={{ margin: "14px 0 6px" }}>Emergency card</h1>
        <p className="muted small">The essentials a doctor or first responder needs, on one card. Print it, keep it on your phone, or share a link when travelling.</p>
        {saved && <p className="success section">Saved.</p>}
        {error && <p className="alert section">{error}</p>}
        {token && (
          <div className="success section">
            <strong>Emergency link ready.</strong> It works for 30 days and shows only this card.<br />
            <code style={{ wordBreak: "break-all" }}>{origin}/s/{token}</code>
          </div>
        )}
      </div>

      <div className="section">
        <EmergencyCard data={{
          person: { full_name: person.full_name, birth_date: person.birth_date, blood_type: person.blood_type, emergency_contact_name: person.emergency_contact_name, emergency_contact_phone: person.emergency_contact_phone, emergency_notes: person.emergency_notes },
          conditions: conditions ?? [], allergies: allergies ?? [], medications: medications ?? [],
        }} ageText={ageLabel(person.birth_date)} />
      </div>

      <div className="row section no-print">
        <PrintButton />
        {canEdit && (
          <form action={createEmergencyLink} style={{ flex: 1 }}>
            <input type="hidden" name="person_id" value={id} />
            <button className="btn full"><Link2 size={16} />Share emergency link</button>
          </form>
        )}
      </div>

      {canEdit && (
        <details className="section card no-print" open={!person.emergency_contact_phone}>
          <summary style={{ fontWeight: 600, color: "var(--sage)" }}>Edit emergency details</summary>
          <form action={updateEmergency} className="stack" style={{ marginTop: 12 }}>
            <input type="hidden" name="person_id" value={id} />
            <div className="grid2">
              <label className="field"><span>Blood type</span>
                <select name="blood_type" defaultValue={person.blood_type ?? ""}><option value="">Unknown</option>{BLOOD_TYPES.map((b) => <option key={b}>{b}</option>)}</select>
              </label>
              <label className="field"><span>Sex</span>
                <select name="sex" defaultValue={person.sex ?? ""}><option value="">—</option><option value="female">Female</option><option value="male">Male</option></select>
              </label>
              <label className="field"><span>Emergency contact</span><input name="emergency_contact_name" defaultValue={person.emergency_contact_name ?? ""} /></label>
              <label className="field"><span>Contact phone</span><input name="emergency_contact_phone" type="tel" defaultValue={person.emergency_contact_phone ?? ""} /></label>
            </div>
            <label className="field"><span>Other important notes</span><textarea name="emergency_notes" defaultValue={person.emergency_notes ?? ""} placeholder="e.g. Has a pacemaker; uses an inhaler" /></label>
            <button className="btn full">Save</button>
          </form>
          <p className="tiny muted" style={{ marginTop: 8 }}>Conditions, allergies and medicines come from the person&apos;s record.</p>
        </details>
      )}
    </>
  );
}
