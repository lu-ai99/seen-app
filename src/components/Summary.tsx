type Item = Record<string, string | null>;
export type SummaryData = {
  person: { full_name: string; relationship?: string | null; birth_date?: string | null; home_country?: string | null };
  conditions: Item[];
  allergies: Item[];
  medications: Item[];
  records: Item[];
};

const label: Record<string, string> = { lab: "Lab", visit: "Visit", prescription: "Prescription", vaccine: "Vaccine", surgery: "Surgery", imaging: "Imaging", other: "Other" };

function List({ items, render }: { items: Item[]; render: (i: Item) => React.ReactNode }) {
  return items.length ? <ul>{items.map((i, k) => <li key={k}>{render(i)}</li>)}</ul> : <p className="muted">None recorded in the family&apos;s documents.</p>;
}

export function Summary({ data, preparedOn }: { data: SummaryData; preparedOn: string }) {
  const countries = Array.from(new Set(data.records.map((r) => r.country).filter(Boolean)));
  const recent = data.records.filter((r) => r.type === "lab" || r.type === "visit" || r.type === "imaging").slice(0, 6);
  const surgeries = data.records.filter((r) => r.type === "surgery");
  const vaccines = data.records.filter((r) => r.type === "vaccine");

  return (
    <div className="sheet">
      <div className="head">
        <span className="wordmark">SEEN</span>
        <span className="tiny muted" style={{ textAlign: "right" }}>DOCTOR SUMMARY<br />Prepared {preparedOn}</span>
      </div>
      <div className="block">
        <h2>{data.person.full_name}</h2>
        <p className="muted small">{[data.person.birth_date && `Born ${data.person.birth_date}`, data.person.relationship, data.person.home_country && `Lives in ${data.person.home_country}`].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="block"><h4>Current conditions</h4><List items={data.conditions} render={(c) => <>{c.name}{c.since && ` (since ${c.since})`}</>} /></div>
      <div className="block"><h4>Current medicines</h4><List items={data.medications} render={(m) => <>{m.local_name}{m.strength && ` ${m.strength}`}{m.generic_name && ` (generic: ${m.generic_name})`}{m.country && ` · ${m.country}`}</>} />
        {data.medications.some((m) => m.generic_name) && <p className="tiny muted">Generic names matched by the family; confirm with a pharmacist.</p>}</div>
      <div className="block"><h4>Allergies</h4><List items={data.allergies} render={(a) => <>{a.substance}{a.reaction && ` (${a.reaction})`}</>} /></div>
      <div className="block"><h4>Recent results and visits</h4><List items={recent} render={(r) => <><strong>{r.record_date ?? "Undated"}</strong> · {label[r.type ?? "other"]}{r.specialty ? ` (${r.specialty})` : ""}: {r.title}{r.notes && ` — ${r.notes}`}{r.country && ` (${r.country})`}</>} /></div>
      <div className="block"><h4>Past surgeries</h4><List items={surgeries} render={(r) => <>{r.title} · {r.record_date ?? "undated"}{r.country && ` (${r.country})`}</>} /></div>
      <div className="block"><h4>Vaccines</h4><List items={vaccines} render={(r) => <>{r.title} · {r.record_date ?? "undated"}{r.country && ` (${r.country})`}</>} /></div>
      <p className="tiny muted" style={{ marginTop: 12 }}>
        {countries.length > 0 && <>Records from {countries.length} {countries.length === 1 ? "country" : "countries"}: {countries.join(", ")}. </>}
        Prepared from the family&apos;s own records. Not medical advice.
      </p>
    </div>
  );
}
