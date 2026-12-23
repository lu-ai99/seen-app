import { RECORD_TYPES, SPECIALTY_GROUPS, specialtyName } from "@/lib/constants";

export type DoctorOption = { id: string; name: string; specialty: string | null };

export function SpecialtySelect({ value }: { value?: string | null }) {
  return (
    <label className="field"><span>Kind of doctor</span>
      <select name="specialty" defaultValue={specialtyName(value) ?? ""}>
        <option value="">Not sure</option>
        {SPECIALTY_GROUPS.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map((i) => <option key={i}>{i}</option>)}</optgroup>)}
      </select>
    </label>
  );
}

export function DoctorSelect({ doctors, value }: { doctors: DoctorOption[]; value?: string | null }) {
  if (!doctors.length) return null;
  return (
    <label className="field"><span>Doctor</span>
      <select name="doctor_id" defaultValue={value ?? ""}>
        <option value="">Not on my list</option>
        {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}{d.specialty ? `, ${specialtyName(d.specialty)}` : ""}</option>)}
      </select>
    </label>
  );
}

export function TypeChips({ value = "lab" }: { value?: string }) {
  return (
    <fieldset><legend>What is it?</legend>
      <div className="chips">
        {RECORD_TYPES.map((t) => (
          <label key={t.value} className="chip"><input type="radio" name="type" value={t.value} defaultChecked={t.value === value} />{t.label}</label>
        ))}
      </div>
    </fieldset>
  );
}
