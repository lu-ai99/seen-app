import { Fact, Head } from "@/components/ui";
import { firstName } from "@/lib/names";
import { type Period, periodText, formatDate, isPlanned, isPrivate, nameWithAge, pregnancyProgress, readVisitNotes, specialtyName } from "@/lib/constants";

type Item = Record<string, string | null>;
export type DoctorPageData = {
  person: { full_name: string; birth_date?: string | null };
  conditions: Item[];
  allergies: Item[];
  medications: Item[];
  records: Item[];
  periods?: Period[];
};

const join = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(", ");
const lines = (items: string[]) => items.join("\n");
const dated = (r: Item) => join([r.title, r.record_date && formatDate(r.record_date), r.country]);

/** The one clear page for a doctor. Used on screen, in print and behind a shared link. */
export function DoctorPage({ data, preparedOn, pregnancyDue, includePrivate = false, shared = false, pickedFor }: {
  data: DoctorPageData; preparedOn: string; pregnancyDue?: string | null; includePrivate?: boolean;
  /** Behind a link an empty part may be empty, or may have been left out. The page cannot say which. */
  shared?: boolean;
  /** Set when the papers were picked one by one, with the kind of doctor if it was chosen. Then every picked paper shows. */
  pickedFor?: string;
}) {
  const picked = pickedFor !== undefined;
  const none = shared ? "None shared" : "None written down";
  const keep = (r: Item) => includePrivate || !isPrivate(r);
  const records = data.records.filter(keep);
  const medications = data.medications.filter(keep);
  const next = records
    .filter((r) => isPlanned({ type: r.type, record_date: r.record_date }))
    .sort((a, b) => (a.record_date! < b.record_date! ? -1 : 1))[0];
  const past = records.filter((r) => !isPlanned({ type: r.type, record_date: r.record_date }));
  const of = (...types: string[]) => past.filter((r) => types.includes(r.type ?? "other"));
  const { reason, sideEffect, question, missing } = readVisitNotes(next?.notes);
  const results = of("lab", "imaging").slice(0, picked ? undefined : 6);
  const visits = of("visit").slice(0, picked ? undefined : 5);
  const conditions = [
    ...data.conditions.filter(keep).map((c) => join([c.name, c.since && `since ${c.since}`])),
    ...of("surgery").map(dated),
  ];
  const vaccines = of("vaccine");
  const rest = picked ? of("prescription", "other") : [];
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
          {data.allergies.length ? lines(data.allergies.map((a) => (a.substance ?? "") + (a.reaction ? ` (${a.reaction})` : ""))) : none}
        </Fact>
        {pregnancy && <Fact label="Pregnant" tone="lilac">{pregnancy.weeksText}, due {formatDate(pregnancyDue)}</Fact>}
        <Fact label="Current medicines" tone="tint">
          {medications.length
            ? lines(medications.map((m) => join([m.local_name, m.strength, m.generic_name && `also called ${m.generic_name}`, m.country])))
            : none}
        </Fact>
        <Fact label="Conditions and operations">{conditions.length ? lines(conditions) : none}</Fact>
        {(results.length > 0 || !picked) && <Fact label={picked ? "Results" : "Recent results"}>
          {results.length ? lines(results.map((r) => dated(r) + (r.notes ? `: ${r.notes}` : ""))) : none}
        </Fact>}
        {visits.length > 0 && (
          <Fact label={picked ? "Visits" : "Recent visits"}>
            {lines(visits.map((r) => {
              const n = readVisitNotes(r.notes);
              return join([r.title, specialtyName(r.specialty) !== r.title && specialtyName(r.specialty), r.record_date && formatDate(r.record_date), r.country])
                + (n.reason ? `: ${n.reason}` : "");
            }))}
          </Fact>
        )}
        {!!data.periods?.length && <Fact label="Periods, as written down">{lines(data.periods.map((d) => `${formatDate(d.started_on)}: ${periodText(d)}`))}</Fact>}
        {rest.length > 0 && <Fact label="Prescriptions and other papers">{lines(rest.map((r) => dated(r) + (r.notes ? `: ${r.notes}` : "")))}</Fact>}
        {vaccines.length > 0 && <Fact label="Vaccinations">{lines(vaccines.map(dated))}</Fact>}
        {sideEffect && <Fact label="Side effect I noticed">{sideEffect}</Fact>}
        {reason && <Fact label="Reason for this visit">{reason}</Fact>}
        {question && <Fact label="My question" tone="lime">{question}</Fact>}
        {missing && <Fact label="Missing">{missing}</Fact>}
      </div>
      {picked && <p className="note">These papers were picked{pickedFor ? ` for this kind of doctor: ${pickedFor}` : " for this page"}. There may be others.</p>}
      <p className="small muted">Prepared from {firstName(data.person.full_name)}’s own records on {formatDate(preparedOn)}. Some records may have been left out. Not medical advice.</p>
    </>
  );
}
