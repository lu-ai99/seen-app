import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, Baby, Eye, X } from "lucide-react";
import { AddLink, Back, Fact, Head, Leaf, Message, RecordRow, Tile } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate, isPlanned, pregnancyProgress, todayIso } from "@/lib/constants";
import { savePregnancy, saveQuestion, setPregnancyStatus } from "../../../actions";

export const metadata = { title: "Pregnancy" };

const TRIMESTERS = [
  { n: 1, label: "First", weeks: "Weeks 1 to 13" },
  { n: 2, label: "Second", weeks: "Weeks 14 to 27" },
  { n: 3, label: "Third", weeks: "From week 28" },
];

export default async function PregnancyPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ id?: string; t?: string; edit?: string; close?: string; saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const { id: pregnancyId, t, edit, close, saved, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  const base = supabase.from("pregnancies").select("*").eq("person_id", id);
  const { data: pg, error: loadError } = await (pregnancyId ? base.eq("id", pregnancyId) : base.order("created_at", { ascending: false }).limit(1)).maybeSingle();
  if (loadError) throw new Error("Could not load the pregnancy");
  if (!pg) notFound();

  const today = todayIso();
  const { data: records, error: recordsError } = await supabase.from("records").select("id, type, title, record_date, country, pregnancy_id").eq("person_id", id)
    .or(`pregnancy_id.eq.${pg.id},and(type.eq.visit,record_date.gte.${today})`).order("record_date", { ascending: false, nullsFirst: false });
  if (recordsError) throw new Error("Could not load the pregnancy papers");

  const now = pregnancyProgress(pg.due_date);
  const active = pg.status === "active";
  const page = `/app/person/${id}/pregnancy?id=${pg.id}`;
  const papers = records.filter((r) => r.pregnancy_id === pg.id && !isPlanned(r, today));
  const nextVisit = active ? records.filter((r) => isPlanned(r, today)).at(-1) : undefined;
  const chosen = TRIMESTERS.find((x) => String(x.n) === t) ?? TRIMESTERS[(active ? now.trimester : 1) - 1];
  const shown = papers.filter((r) => (r.record_date ? pregnancyProgress(pg.due_date, r.record_date).trimester === chosen.n : chosen.n === (active ? now.trimester : 1)));
  const questions = String(pg.notes ?? "").split("\n").filter(Boolean);
  const ids = <><input type="hidden" name="person_id" value={id} /><input type="hidden" name="pregnancy_id" value={pg.id} /></>;

  if (edit && canEdit && active) {
    return (
      <>
        <Back href={page} />
        <Head title="Change the due date" sub="Use the date your doctor gave you." />
        <Message error={error} />
        <form action={savePregnancy} className="stack">{ids}
          <label className="field"><span>Due date</span><input type="date" name="due_date" required defaultValue={pg.due_date} /></label>
          <Submit>Save</Submit>
        </form>
      </>
    );
  }
  if (close && canEdit && active) {
    return (
      <>
        <Back href={page} />
        <Head title="Close this pregnancy" sub="The weeks will stop. The scans, tests and questions stay in the history." />
        <Message error={error} />
        <p className="note">You do not need to tell us why.</p>
        <form action={setPregnancyStatus} className="stack push">{ids}<input type="hidden" name="status" value="ended" />
          <Submit className="btn dark" busy="Closing">Close it</Submit>
          <Link className="btn outline" href={page}>Go back</Link>
        </form>
      </>
    );
  }

  return (
    <>
      <Back href={isMe ? "/app" : `/app/person/${id}`} />
      {active ? (
        <section className="hero lilac">
          <Leaf color="#101B35" />
          <h1>{now.weeksText}</h1>
          <p>{isMe ? "" : `${firstName(person.full_name)}. `}Due {formatDate(pg.due_date)}. {now.trimesterName} trimester.</p>
        </section>
      ) : (
        <Head title={pg.status === "born" ? "A pregnancy, kept" : "It is closed"} sub={pg.status === "born" ? "Closed when the baby arrived. The papers stay here." : "The records are kept in the history. Only you see them, unless you share them."} />
      )}
      <Message error={error} saved={saved && "Saved."} />

      <section className="section">
        <nav className="chips even" aria-label="Trimester">
          {TRIMESTERS.map((x) => <Link key={x.n} className="chip" href={`${page}&t=${x.n}`} scroll={false} aria-current={x.n === chosen.n ? "true" : undefined}>{x.label}</Link>)}
        </nav>
        {nextVisit && chosen.n === now.trimester && <Link href={`/app/record/${nextVisit.id}`}><Fact label="Next visit" big>{formatDate(nextVisit.record_date)}</Fact></Link>}
        <div>{shown.map((r) => <RecordRow key={r.id} record={r} />)}</div>
        <p className="small muted">{chosen.weeks}. {shown.length === 0 ? "No papers yet." : shown.length === 1 ? "One paper." : `${shown.length} papers.`}</p>
        {canEdit && active && <AddLink href={`/app/add?person=${id}&pregnancy=${pg.id}`}>Add a scan or test</AddLink>}
      </section>

      {(active || questions.length > 0) && (
        <section className="section">
          <h2>{isMe ? "Questions for my doctor" : "Questions for the doctor"}</h2>
          {questions.length > 0 && (
            <div className="fact tint">
              {questions.map((q, i) => (
                <div key={i} className="line"><span>{q}</span>
                  {canEdit && active && <form action={saveQuestion}>{ids}<input type="hidden" name="remove" value={q} /><button className="link" aria-label={`Remove: ${q}`} style={{ minWidth: 48, justifyContent: "center" }}><X aria-hidden /></button></form>}
                </div>
              ))}
            </div>
          )}
          {canEdit && active && (
            <form key={questions.length} action={saveQuestion} className="stack">{ids}
              <input name="question" aria-label="Write a question" placeholder="Write a question" maxLength={300} />
              <Submit className="btn outline">Add this question</Submit>
            </form>
          )}
        </section>
      )}

      <div className="tiles">
        <Tile href="/app/family" wide tone="midnight" icon={Eye} title="Who can see this" sub="Only you, unless you share it" />
        {canEdit && active && <Tile href={`/app/person/${id}/pregnancy/birth?id=${pg.id}`} tone="lime" icon={Baby} title="The baby has arrived" sub="Start the baby’s own record" />}
        {canEdit && active && <Tile href={`${page}&close=1`} icon={Archive} title="Close this pregnancy" sub="No reason needed" />}
        {pg.status === "born" && pg.baby_person_id && <Tile href={`/app/person/${pg.baby_person_id}`} wide tone="lime" icon={Baby} title="Open the baby’s record" />}
      </div>
      {canEdit && active && (
        <div className="stack">
          <Link className="btn" href={nextVisit ? `/app/visit?person=${id}&id=${nextVisit.id}` : `/app/visit?person=${id}&specialty=Gynaecologist`}>Prepare {isMe ? "my" : "the"} next visit</Link>
          <Link className="link" href={`${page}&edit=1`}>Change the due date</Link>
        </div>
      )}
      {canEdit && pg.status === "ended" && (
        <form action={setPregnancyStatus}>{ids}<input type="hidden" name="status" value="active" /><Submit className="btn outline" busy="Opening">Open it again</Submit></form>
      )}
      <p className="small muted">SEEN keeps the papers in order. It does not give medical advice. If something worries you, call your doctor or midwife.</p>
    </>
  );
}
