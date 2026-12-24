import { Fact, Head } from "@/components/ui";
import { firstName } from "@/lib/names";
import { supportText, type SupportEntry } from "@/lib/care";
import { formatDate, nameWithAge } from "@/lib/constants";

type Item = Record<string, string | null>;
export type SchoolData = {
  person: { full_name: string; birth_date?: string | null; emergency_contact_name?: string | null; emergency_contact_phone?: string | null };
  allergies: Item[]; medications: Item[]; records: Item[]; support?: SupportEntry[];
};

const join = (list: (string | null | undefined | false)[], by = ", ") => list.filter(Boolean).join(by);

/** What a school can be shown, as plain lines. An empty line means there is nothing to show. */
export function schoolLines(d: SchoolData) {
  return {
    allergies: d.allergies.map((a) => a.substance + (a.reaction ? ` (${a.reaction})` : "")).join("\n"),
    vaccinations: d.records.filter((r) => r.type === "vaccine").map((v) => join([v.title, v.record_date && formatDate(v.record_date), v.country])).join("\n"),
    medicines: d.medications.map((m) => join([m.local_name, m.strength])).join("\n"),
    contact: join([d.person.emergency_contact_name, d.person.emergency_contact_phone], "\n"),
    support: supportText(d.support ?? []),
  };
}

/** Behind a school link. A part with nothing in it was either left out or is empty, so it says only that nothing is shared. */
export function SchoolFacts({ data }: { data: SchoolData }) {
  const l = schoolLines(data);
  const none = "None shared";
  return (
    <>
      <Head title={nameWithAge(data.person.full_name, data.person.birth_date)} sub="A page for school" />
      <div className="stack tight">
        <Fact label="Allergies" tone="midnight" big>{l.allergies || none}</Fact>
        <Fact label="Daily medicines" tone="tint">{l.medicines || none}</Fact>
        <Fact label="Vaccinations">{l.vaccinations || none}</Fact>
        {l.support && <Fact label="Support plan" tone="lime">{l.support}</Fact>}
        <Fact label="Who to call">{l.contact || none}</Fact>
      </div>
      <p className="small muted">This page shows only what {firstName(data.person.full_name)}’s family chose. Not medical advice.</p>
    </>
  );
}
