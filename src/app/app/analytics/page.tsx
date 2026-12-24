import Link from "next/link";
import { FlaskConical, Lock, NotebookPen, Pill, Ruler, Stethoscope, type LucideIcon } from "lucide-react";
import { AnalyticsFilters, type Filter } from "@/components/AnalyticsFilters";
import { AnalyticsLine } from "@/components/AnalyticsLine";
import { Head } from "@/components/ui";
import { PERIODS, countDays, countWords, periodStart, type Dot } from "@/lib/analytics";
import { formatDate, isPlanned, nameWithAge, pregnancyProgress, todayIso } from "@/lib/constants";
import { isChild, pickName, pickPerson, requireFamily, shortName, womenParts } from "@/lib/family";
import { firstName } from "@/lib/names";
import { closedExtra } from "@/lib/plan";
import { byTest, convert, round, sameName, sameUnit, type LabValue } from "@/lib/results";

export const metadata = { title: "Analytics" };

type Query = { person?: string; what?: string; period?: string; test?: string };
type Measure = { name: string; unit: string; dots: Dot[] };
type Note = { kind: "medicine" | "event"; title: string; detail: string | null; happened_on: string; is_private: boolean };
type Size = { id: string; measured_on: string; weight_kg: number | null; height_cm: number | null; head_cm: number | null };

const SIZES = [
  { key: "weight_kg", name: "Weight", unit: "kg" },
  { key: "height_cm", name: "Height", unit: "cm" },
  { key: "head_cm", name: "Head size", unit: "cm" },
] as const;

const ROWS = 1000; // the most the database gives at once
/** Reads to the end. Medicines written down several times a day pass a thousand lines within a year. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + ROWS - 1);
    if (error) throw new Error("Could not load the analytics");
    rows.push(...(data as T[]));
    if ((data as T[]).length < ROWS) return rows;
  }
}

/** One test in one unit, the one on the newest paper. Every number keeps the words printed next to it. */
function measureOf(rows: LabValue[]): Measure {
  const unit = rows.find((v) => v.unit)?.unit ?? "";
  return {
    name: rows[0].name, unit,
    dots: rows.map((v): Dot => {
      const same = sameUnit(v.unit, unit), now = v.value === null ? null : convert(v.name, v.value, v.unit, unit);
      return { id: v.id, day: v.measured_on, text: v.printed, unit: v.unit ?? "", value: now === null || same ? now : Number(round(now)), about: now === null || same ? null : `${round(now)} ${unit}`, range: v.printed_range, isPrivate: !!v.part };
    }).reverse(),
  };
}

/** These say where or how, not what, so the person's own words are counted instead. */
const wordsOf = (n: Note) => {
  const words = n.detail && !["How I feel", "Something else"].includes(n.detail) ? n.detail : n.title;
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const notSymptoms = ["At a visit", "Ate something new"];

function Top({ name, icon: Icon }: { name: string; icon: LucideIcon }) {
  return <div className="card-top"><h2>{name}</h2><Icon aria-hidden /></div>;
}

function Empty({ name, icon, tone = "grey", text, add }: { name: string; icon: LucideIcon; tone?: string; text: string; add?: { href: string; label: string } | false }) {
  return (
    <section className={`card ${tone}`}>
      <Top name={name} icon={icon} />
      <p className="small strong">{text}</p>
      {add && <Link className="card-link" href={add.href}>{add.label}</Link>}
    </section>
  );
}

/** Words with a bar for how many times each was written down. The first eight show, the rest open. */
function Counts({ rows }: { rows: { words: string; note?: string; count: number | null; hidden: number }[] }) {
  const most = Math.max(1, ...rows.map((r) => r.count ?? 0));
  const list = (some: typeof rows) => (
    <ul className="counts">
      {some.map((r) => (
        <li key={r.words}>
          <p>
            <span>{r.words}{r.hidden > 0 && <span className="locked"><Lock size={16} aria-hidden />{r.count === null || r.hidden === r.count ? "private" : `${r.hidden} private`}</span>}{r.note && <small>{r.note}</small>}</span>
            {r.count !== null && <b>{r.count}</b>}
          </p>
          {!!r.count && <i style={{ width: `${(r.count / most) * 100}%` }} />}
        </li>
      ))}
    </ul>
  );
  return <>{list(rows.slice(0, 8))}{rows.length > 8 && <details><summary>See {rows.length - 8} more</summary>{list(rows.slice(8))}</details>}</>;
}

export default async function Analytics({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const { supabase } = await requireFamily();
  const { person, people, me, isMe } = await pickPerson(q.person, (p) => p.seesHistory);
  if (!person) return <Head title="Analytics" sub="Add someone first, then their numbers show here." />;
  const id = person.id, child = isChild(person), today = todayIso();

  const [values, sizeRows, meds, notes, records, pregnancy, women, closed] = await Promise.all([
    readAll<LabValue>((a, b) => supabase.from("lab_values").select("id, name, printed, value, unit, printed_range, measured_on, record_id, part").eq("person_id", id).order("created_at", { ascending: false }).order("id").range(a, b)),
    readAll<Size>((a, b) => supabase.from("growth_measurements").select("id, measured_on, weight_kg, height_cm, head_cm").eq("person_id", id).order("measured_on").order("created_at").order("id").range(a, b)),
    readAll<{ local_name: string; strength: string | null; part: string | null; created_at: string }>((a, b) => supabase.from("medications").select("local_name, strength, part, created_at").eq("person_id", id).eq("is_current", true).order("created_at").order("id").range(a, b)),
    readAll<Note>((a, b) => supabase.from("care_notes").select("kind, title, detail, happened_on, is_private").eq("person_id", id).order("happened_on").order("id").range(a, b)),
    readAll<{ type: string; record_date: string | null }>((a, b) => supabase.from("records").select("type, record_date").eq("person_id", id).eq("type", "visit").not("record_date", "is", null).order("record_date").order("id").range(a, b)),
    isMe ? supabase.from("pregnancies").select("due_date").eq("person_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1) : null,
    isMe ? womenParts() : ([] as string[]),
    person.canEdit ? closedExtra(id, "results_over_time") : null,
  ]);

  const tests = byTest(values.map((v) => ({ ...v, value: v.value === null ? null : Number(v.value) }))).map(measureOf);
  const sizes = SIZES.filter((s) => child || s.key === "weight_kg").map(({ key, name, unit }): Measure => ({
    name, unit,
    dots: sizeRows.filter((r) => r[key] !== null).map((r) => ({ id: r.id, day: r.measured_on, text: String(Number(r[key])), unit, value: Number(r[key]), about: null, range: null, isPrivate: false })),
  })).filter((m) => m.dots.length);
  const symptoms = notes.filter((n) => n.kind === "event" && !notSymptoms.includes(n.detail ?? ""));
  const doses = notes.filter((n) => n.kind === "medicine");
  const visits = records.filter((r) => !isPlanned(r, today)).map((r) => r.record_date!);

  // ---------- What is chosen ----------
  const kinds = [
    { key: "all", label: "Everything" },
    ...(tests.length ? [{ key: "results", label: "Results" }] : []),
    { key: "size", label: child ? "Growth" : "Weight" }, { key: "medicines", label: "Medicines" }, { key: "symptoms", label: "Symptoms" }, { key: "visits", label: "Visits" },
  ];
  const what = kinds.find((k) => k.key === q.what)?.key ?? "all";
  const period = PERIODS.find((p) => p.key === q.period)?.key ?? "1y";
  const from = periodStart(period, today, [...[...tests, ...sizes].flatMap((m) => m.dots.map((d) => d.day)), ...notes.map((n) => n.happened_on), ...visits]);
  const inside = (day: string) => day >= from;
  const href = (change: Query) => {
    const now = { person: isMe ? undefined : id, what: what === "all" ? undefined : what, period: period === "1y" ? undefined : period, ...change };
    const p = new URLSearchParams(Object.entries(now).filter((e): e is [string, string] => !!e[1]));
    return `/app/analytics${p.size ? `?${p}` : ""}`;
  };
  const filters: Filter[] = [
    ...(people.length > 1 ? [{
      key: "person", question: "Whose record?",
      options: [...people].sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id)).map((p) => ({ label: p.id === me?.id ? "Me" : shortName(p), sub: p.id === me?.id ? p.full_name : [p.full_name, p.relationship].filter(Boolean).join(", "), href: href({ person: p.id === me?.id ? undefined : p.id }), on: p.id === id })),
    }] : []),
    { key: "what", question: "What do you want to see?", set: what !== "all", options: kinds.map((k) => ({ label: k.label, href: href({ what: k.key === "all" ? undefined : k.key }), on: k.key === what })) },
    { key: "period", question: "Which period?", options: PERIODS.map((p) => ({ label: p.label, href: href({ period: p.key === "1y" ? undefined : p.key }), on: p.key === period })) },
  ];

  // ---------- What the period holds ----------
  const show = (k: string) => what === "all" || what === k;
  const cut = (m: Measure) => ({ ...m, dots: m.dots.filter((d) => inside(d.day)) });
  const near = Date.parse(today) - Date.parse(from) < 100 * 864e5;
  const start = near ? formatDate(from) : formatDate(from).replace(/^\d+ /, "");
  const nothing = person.canEdit ? "Nothing written down in this period." : "Nothing you can see in this period.";
  const line = (m: Measure, tone: "teal" | "grey") => {
    const Icon = tone === "teal" ? FlaskConical : Ruler;
    const { dots } = cut(m);
    return dots.length
      ? <AnalyticsLine key={`${id} ${m.name} ${from}`} name={m.name} unit={m.unit} dots={dots} from={from} today={today} start={start} tone={tone} icon={<Icon aria-hidden />} />
      : <Empty key={m.name} name={m.name} icon={Icon} tone={tone} text={nothing} />;
  };
  const minis = (list: Measure[], to: (m: Measure) => string) => {
    const tiles = list.map(cut).filter((m) => m.dots.length);
    return tiles.length > 0 && (
      <div className={tiles.length > 1 ? "tiles" : undefined}>
        {tiles.map((m) => { const d = m.dots.at(-1)!; return <Link key={m.name} className="mini" href={to(m)} replace transitionTypes={["still"]}><b>{m.name}</b><span className="mini-figure">{d.text} <small>{d.unit}</small></span><span className="small strong">{formatDate(d.day)}{d.isPrivate && <span className="locked"><Lock size={14} aria-hidden />private</span>}</span></Link>; })}
      </div>
    );
  };

  // The one asked for, else the one with the most numbers in this period, so there is a line to look at
  const mainTest = tests.find((t) => q.test && sameName(t.name, q.test)) ?? [...tests].sort((a, b) => cut(b).dots.length - cut(a).dots.length)[0];
  const taken = countWords(doses.filter((n) => inside(n.happened_on)).map((n) => ({ words: n.title, isPrivate: n.is_private })));
  const current = meds.map((m) => {
    const times = taken.find((t) => sameName(t.words, m.local_name));
    return { words: [m.local_name, m.strength].filter(Boolean).join(", "), note: `Added ${formatDate(m.created_at.slice(0, 10))}`, count: times?.count ?? null, hidden: m.part ? times?.count ?? 1 : times?.hidden ?? 0 };
  });
  const others = taken.filter((t) => !meds.some((m) => sameName(m.local_name, t.words))).map((t) => ({ ...t, note: "Not in the list of medicines now" }));
  const felt = symptoms.filter((n) => inside(n.happened_on));
  const seen = visits.filter(inside), bars = countDays(seen, from, today), tallest = Math.max(2, ...bars.map((b) => b.count));
  const add = (h: string, label: string) => person.canEdit && { href: h, label };

  const week = pregnancy?.data?.[0] && women.includes("pregnancy") && `week ${pregnancyProgress(pregnancy.data[0].due_date).week} of pregnancy`;
  const sub = isMe ? [firstName(person.full_name), week].filter(Boolean).join(", ") : `${nameWithAge(pickName(person, me), person.birth_date)}${person.access === "helper" ? ". You help with this record" : ""}`;

  return (
    <>
      <Head title="Analytics" sub={sub} />
      <AnalyticsFilters filters={filters} />
      <div className="cards">
        {what === "all" && mainTest && <>{line(mainTest, "teal")}{minis(tests.filter((t) => t !== mainTest), (m) => href({ test: m.name }))}</>}
        {what === "results" && tests.map((t) => line(t, "teal"))}

        {show("size") && (sizes.length
          ? what === "all" ? <>{line(sizes[0], "grey")}{minis(sizes.slice(1), () => href({ what: "size" }))}</> : sizes.map((m) => line(m, "grey"))
          : <Empty name={child ? "Growth" : "Weight"} icon={Ruler} text={nothing} add={add(`/app/person/${id}/${child ? "growth" : "profile"}`, child ? "Add a measurement" : "Add a weight")} />)}

        {show("medicines") && (current.length + others.length
          ? (
            <section className="card tint">
              <Top name="Medicines" icon={Pill} />
              <p className="figure">{current.length} <small>now</small></p>
              <Counts rows={[...current, ...others]} />
              {taken.length > 0 && <p className="small strong">The bars show how many times each was written down in this period.</p>}
            </section>
          )
          : <Empty name="Medicines" icon={Pill} tone="tint" text={nothing} add={add(`/app/person/${id}/profile`, "Add a medicine")} />)}

        {show("symptoms") && (felt.length
          ? (
            <section className="card grey">
              <Top name="Symptoms" icon={NotebookPen} />
              <p className="figure">{felt.length} <small>{felt.length === 1 ? "time" : "times"} written down</small></p>
              <Counts rows={countWords(felt.map((n) => ({ words: wordsOf(n), isPrivate: n.is_private })))} />
            </section>
          )
          : <Empty name="Symptoms" icon={NotebookPen} text={nothing} add={add(`/app/person/${id}/notes?new=event`, "Write something down")} />)}

        {show("visits") && (seen.length
          ? (
            <section className="card midnight">
              <Top name="Visits" icon={Stethoscope} />
              <p className="figure">{seen.length} <small>{seen.length === 1 ? "visit" : "visits"} to a doctor</small></p>
              <div className={`bars${bars.length > 14 ? " many" : ""}`} role="img" aria-label={bars.filter((b) => b.count).map((b) => `${b.name}: ${b.count}`).join(", ")}>
                {bars.map((b) => <span key={b.name}><i className={b.count ? "some" : undefined} style={{ height: b.count ? (b.count / tallest) * 84 : 4 }} />{bars.length <= 14 && <small>{b.short}</small>}</span>)}
              </div>
              {bars.length > 14 && <p className="ends-of"><span>{start}</span><span>Today</span></p>}
            </section>
          )
          : <Empty name="Visits" icon={Stethoscope} tone="midnight" text={nothing} add={add(`/app/add?person=${id}&type=visit`, "Add a visit")} />)}

        {what === "all" && !tests.length && person.canEdit && !closed && <Empty name="Results" icon={FlaskConical} tone="teal" text="Copy a number from a lab paper, and see how it changes." add={add(`/app/person/${id}/results?add=1`, "Write down a result")} />}
      </div>
      {person.canEdit && <Link className="btn" href={`/app/person/${id}/summary`}>Show this to a doctor</Link>}
      <p className="small muted">
        These are the numbers {isMe ? "you wrote down" : "written down in this record"}. SEEN does not say if they are high, low or normal. Ask {isMe ? "your" : "the"} doctor what they mean.
        {isMe ? " Private entries stay hidden when you share your record." : person.canEdit ? ` Private entries are only for those who look after ${shortName(person)}’s record.` : " You see what was shared with you."}
      </p>
    </>
  );
}
