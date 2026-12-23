import { Fact, Head } from "@/components/ui";
import { firstName } from "@/lib/names";
import { formatDate, isMentalHealth, isPlanned, nameWithAge, pregnancyProgress, readVisitNotes, specialtyName } from "@/lib/constants";

type Item = Record<string, string | null>;
export type DoctorPageData = {
  person: { full_name: string; birth_date?: string | null };
  conditions: Item[];
  allergies: Item[];
  medications: Item[];
  records: Item[];
};

const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(", ");
const lines = (items: string[]) => items.join("\n");
const dated = (r: Item) => join([r.title, r.record_date && formatDate(r.record_date), r.country]);

/** The one clear page for a doctor. Used on screen, in print and behind a shared link. */
export function DoctorPage({ data, preparedOn, pregnancyDue, includeMind = false }: {
  data: DoctorPageData; preparedOn: string; pregnancyDue?: string | null; includeMind?: boolean;
}) {
  const records = data.records.filter((r) => includeMind || !isMentalHealth(r.specialty));
  const next = records
    .filter((r) => isPlanned({ type: r.type, record_date: r.record_date }))
    .sort((a, b) => (a.record_date! < b.record_date! ? -1 : 1))[0];
  const past = records.filter((r) => !isPlanned({ type: r.type, record_date: r.record_date }));
  const of = (...types: string[]) => past.filter((r) => types.includes(r.type ?? "other"));
  const { reason, sideEffect, question, missing } = readVisitNotes(next?.notes);
  const results = of("lab", "imaging").slice(0, 6);
  const visits = of("visit").slice(0, 5);
  const conditions = [
    ...data.conditions.map((c) => join([c.name, c.since && `since ${c.since}`])),
    ...of("surgery").map(dated),
  ];
  const vaccines = of("vaccine");
  const pregnancy = pregnancyDue ? pregnancyProgress(pregnancyDue) : null;

  return (
    <>
      <Head
        title={nameWithAge(data.person.full_name, data.person.birth_date)}
        sub={next
          ? join([next.title, next.record_date && formatDate(next.record_date)])
          : data.person.birth_date ? `Born ${formatDate(data.person.birth_date)}` : "Health page for a doctor"}
      />
      <div className="stack tight">
        <Fact label="Allergies" tone="midnight" big>
          {data.allergies.length ? lines(data.allergies.map((a) => (a.substance ?? "") + (a.reaction ? ` (${a.reaction})` : ""))) : "None written down"}
        </Fact>
        {pregnancy && <Fact label="Pregnant" tone="lilac">{pregnancy.weeksText}, due {formatDate(pregnancyDue)}</Fact>}
        <Fact label="Current medicines" tone="tint">
          {data.medications.length
            ? lines(data.medications.map((m) => join([m.local_name, m.strength, m.generic_name && `also called ${m.generic_name}`, m.country])))
            : "None written down"}
        </Fact>
        <Fact label="Conditions and operations">{conditions.length ? lines(conditions) : "None written down"}</Fact>
        <Fact label="Recent results">
          {results.length ? lines(results.map((r) => dated(r) + (r.notes ? `: ${r.notes}` : ""))) : "None written down"}
        </Fact>
        {visits.length > 0 && (
          <Fact label="Recent visits">
            {lines(visits.map((r) => {
              const n = readVisitNotes(r.notes);
              return join([r.title, specialtyName(r.specialty) !== r.title && specialtyName(r.specialty), r.record_date && formatDate(r.record_date), r.country])
                + (n.reason ? `: ${n.reason}` : "");
            }))}
          </Fact>
        )}
        {vaccines.length > 0 && <Fact label="Vaccinations">{lines(vaccines.map(dated))}</Fact>}
        {sideEffect && <Fact label="Side effect I noticed">{sideEffect}</Fact>}
        {reason && <Fact label="Reason for this visit">{reason}</Fact>}
        {question && <Fact label="My question" tone="lime">{question}</Fact>}
        {missing && <Fact label="Missing">{missing}</Fact>}
      </div>
      <p className="small muted">Prepared from {firstName(data.person.full_name)}’s own records on {formatDate(preparedOn)}. Some records may have been left out. Not medical advice.</p>
    </>
  );
}
