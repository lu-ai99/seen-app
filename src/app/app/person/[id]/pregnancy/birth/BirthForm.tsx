"use client";
import { useState } from "react";
import { Submit } from "@/components/buttons";
import { recordBirth } from "../../../../actions";

const WHICH = ["", "Second baby’s ", "Third baby’s "];

export function BirthForm({ personId, pregnancyId, today }: { personId: string; pregnancyId: string; today: string }) {
  const [count, setCount] = useState(1);
  return (
    <form action={recordBirth} className="stack">
      <input type="hidden" name="person_id" value={personId} /><input type="hidden" name="pregnancy_id" value={pregnancyId} />
      <fieldset><legend>How many babies?</legend>
        <div className="chips even">
          {["One", "Twins", "Three"].map((l, i) => <label key={l} className="chip"><input type="radio" name="babies" checked={count === i + 1} onChange={() => setCount(i + 1)} />{l}</label>)}
        </div>
      </fieldset>
      {WHICH.slice(0, count).map((which, i) => (
        <div key={i} className="stack">
          <label className="field"><span>{which ? `${which}name` : "Name"}</span><input name={`baby_name_${i + 1}`} required maxLength={120} /></label>
          <label className="field"><span>{which ? `${which}weight at birth (kg)` : "Weight at birth (kg), if you know it"}</span><input name={`birth_weight_${i + 1}`} inputMode="decimal" /></label>
        </div>
      ))}
      <label className="field"><span>Date of birth</span><input type="date" name="birth_date" required max={today} /></label>
      <label className="field"><span>Hospital</span><input name="hospital" /></label>
      <Submit busy="Starting">Start the record</Submit>
    </form>
  );
}
