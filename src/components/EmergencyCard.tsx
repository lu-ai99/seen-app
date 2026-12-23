import { Phone } from "lucide-react";
import { Fact } from "@/components/ui";
import { firstName } from "@/lib/names";
import { nameWithAge, pregnancyProgress } from "@/lib/constants";

type Item = Record<string, string | null>;
export type EmergencyData = {
  person: { full_name: string; birth_date?: string | null; blood_type?: string | null; emergency_contact_name?: string | null; emergency_contact_phone?: string | null; emergency_notes?: string | null };
  conditions: Item[];
  allergies: Item[];
  medications: Item[];
};

const NONE = "None written down";

export function EmergencyCard({ data, pregnancyDue, children }: { data: EmergencyData; pregnancyDue?: string | null; children?: React.ReactNode }) {
  const p = data.person;
  return (
    <div className="emergency">
      <h1>Emergency card</h1>
      <div className="tiles">
        {pregnancyDue && <Fact label="Pregnant" tone="white">{pregnancyProgress(pregnancyDue).weeksText}</Fact>}
        <Fact label="Name" tone="white">{nameWithAge(p.full_name, p.birth_date)}</Fact>
        <Fact label={data.allergies.length > 1 ? "Allergies" : "Allergy"} tone="midnight">
          {data.allergies.length ? data.allergies.map((a) => (a.substance ?? "") + (a.reaction ? ` (${a.reaction})` : "")).join("\n") : NONE}
        </Fact>
        <Fact label="Medicines" tone="white" wide={false}>
          {data.medications.length ? data.medications.map((m) => [m.local_name, m.strength].filter(Boolean).join(", ")).join("\n") : NONE}
        </Fact>
        <Fact label="Blood type" tone="white" wide={false}>{p.blood_type || "Not recorded"}</Fact>
        {data.conditions.length > 0 && <Fact label="Conditions" tone="white">{data.conditions.map((c) => c.name).join("\n")}</Fact>}
        {p.emergency_notes && <Fact label="Good to know" tone="white">{p.emergency_notes}</Fact>}
        <Fact label="Call" tone="white">
          {[p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join("\n") || "Nobody added yet"}
        </Fact>
      </div>
      <div className="stack push">
        {p.emergency_contact_phone && (
          <a className="btn white no-print" href={`tel:${p.emergency_contact_phone.replace(/[^\d+]/g, "")}`}>
            <Phone aria-hidden />Call {p.emergency_contact_name ? firstName(p.emergency_contact_name).replace(/,$/, "") : "now"}
          </a>
        )}
        {children}
        <p className="small">From {firstName(p.full_name)}’s own records. Not medical advice.</p>
      </div>
    </div>
  );
}
