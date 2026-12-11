type Item = Record<string, string | null>;
export type EmergencyData = {
  person: { full_name: string; birth_date?: string | null; blood_type?: string | null; emergency_contact_name?: string | null; emergency_contact_phone?: string | null; emergency_notes?: string | null };
  conditions: Item[];
  allergies: Item[];
  medications: Item[];
};

export function EmergencyCard({ data, ageText }: { data: EmergencyData; ageText?: string | null }) {
  const p = data.person;
  return (
    <div className="emergency-card">
      <div className="row between">
        <span className="wordmark" style={{ fontSize: 16 }}><img src="/seen-mark.svg" alt="" />SEEN</span>
        <span className="chip" style={{ background: "#fbe4df", color: "var(--danger)" }}>EMERGENCY CARD</span>
      </div>
      <h2 style={{ marginTop: 12 }}>{p.full_name}</h2>
      <p className="small muted">{[p.birth_date && `Born ${p.birth_date}`, ageText].filter(Boolean).join(" · ")}</p>
      <div className="grid2" style={{ marginTop: 8 }}>
        <div><h4>Blood type</h4><p className="small"><strong>{p.blood_type || "Unknown"}</strong></p></div>
        <div><h4>Emergency contact</h4><p className="small">{p.emergency_contact_name || "—"}{p.emergency_contact_phone && <><br /><a href={`tel:${p.emergency_contact_phone}`}>{p.emergency_contact_phone}</a></>}</p></div>
      </div>
      <h4>Allergies</h4>
      <p className="small">{data.allergies.length ? data.allergies.map((a) => a.substance + (a.reaction ? ` (${a.reaction})` : "")).join(", ") : "None recorded"}</p>
      <h4>Conditions</h4>
      <p className="small">{data.conditions.length ? data.conditions.map((c) => c.name).join(", ") : "None recorded"}</p>
      <h4>Current medicines</h4>
      <p className="small">{data.medications.length ? data.medications.map((m) => `${m.local_name}${m.strength ? " " + m.strength : ""}${m.generic_name ? ` (${m.generic_name})` : ""}`).join(", ") : "None recorded"}</p>
      {p.emergency_notes && <><h4>Important notes</h4><p className="small">{p.emergency_notes}</p></>}
      <p className="tiny muted" style={{ marginTop: 12 }}>From the family&apos;s own records. Not medical advice.</p>
    </div>
  );
}
