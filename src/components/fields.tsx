import { PAPER_PARTS, RECORD_TYPES, SPECIALTY_GROUPS, specialtyName } from "@/lib/constants";

export type DoctorOption = { id: string; name: string; specialty: string | null };

export function SpecialtySelect({ value, name = "specialty" }: { value?: string | null; name?: string }) {
  return (
    <label className="field"><span>Kind of doctor</span>
      <select name={name} defaultValue={specialtyName(value) ?? ""}>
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

/** Something marked private stays off the emergency card, the page and every link, unless it is switched on by name. */
export function PrivateSelect({ value }: { value?: string | null }) {
  return (
    <label className="field"><span>Is it private?</span>
      <select name="part" defaultValue={value ?? ""}>
        <option value="">No, like the rest</option>
        {PAPER_PARTS.map((p) => <option key={p.value} value={p.value}>{p.value === "private" ? "Yes, keep it private" : `Yes, ${p.label.toLowerCase().replace("pcos", "PCOS")}`}</option>)}
      </select>
    </label>
  );
}

/** How long a link works. */
export function DayChips({ value }: { value: 1 | 7 | 30 }) {
  return (
    <fieldset><legend>The link works for</legend>
      <div className="chips even">
        {[[1, "1 day"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => <label key={d} className="chip"><input type="radio" name="days" value={d} defaultChecked={d === value} />{l}</label>)}
      </div>
    </fieldset>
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
