import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { X } from "lucide-react";
import { Back, Head, Message, RecordRow, type RecordRowData } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { When } from "@/components/LocalNow";
import { getPerson, isChild, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { CARE, MOODS, isCarePart } from "@/lib/care";
import { closedExtra } from "@/lib/plan";
import { ExtraClosed } from "@/components/ExtraClosed";
import { formatDate, isPlanned } from "@/lib/constants";
import { addEntry, foodAllergy, removeEntry } from "../../../../care-actions";

export const metadata = { title: "Care" };
type Entry = { id: string; area: string; title: string; detail: string | null; entry_date: string | null; author_name: string | null };

const HEADS = {
  after_birth: () => ["After the birth", "Your own care, apart from the baby’s."],
  pcos: () => ["PCOS", "Everything for your gynaecologist or hormone doctor, together."],
  sexual_health: () => ["Sexual health", "Only you can see this, unless you share it."],
  food: (n: string) => [`${n}’s food`, "Feeding, reactions and foods to avoid"],
  support: (n: string) => [`${n}’s support plan`, "For anyone looking after them on a hard day, at home or at school."],
};

export default async function Care({ params, searchParams }: {
  params: Promise<{ id: string; part: string }>; searchParams: Promise<{ area?: string; saved?: string; removed?: string; error?: string }>;
}) {
  const { id, part } = await params;
  const { area: asked, saved, removed, error } = await searchParams;
  if (!isCarePart(part)) notFound();
  const { supabase } = await requireFamily();
  const { person: p, isMe, canEdit } = await getPerson(id);
  const care = CARE[part], name = firstName(p.full_name);
  if (care.own ? !p.owner_user_id : !isChild(p) && part === "food") redirect(isMe ? "/app/me" : `/app/person/${id}`);
  const area = care.areas.find((a) => a.name === asked) ?? care.areas.find((a) => a.name === care.first)!;
  const [entries, papers, meds, allergies] = await Promise.all([
    supabase.from("health_entries").select("id, area, title, detail, entry_date, author_name").eq("person_id", id).eq("part", part).order("entry_date", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    supabase.from("records").select("id, type, title, record_date, country").eq("person_id", id).eq("part", part).order("record_date", { ascending: false, nullsFirst: false }),
    supabase.from("medications").select("id, local_name, strength").eq("person_id", id).eq("part", part).eq("is_current", true).order("created_at"),
    supabase.from("allergies").select("id, substance").eq("person_id", id),
  ]);
  if (entries.error || papers.error || meds.error || allergies.error) throw new Error("Could not load this page");
  const all = entries.data as Entry[];
  const here = all.filter((e) => e.area === area.name);
  const marked = (papers.data as RecordRowData[]).filter((r) => area.types?.includes(r.type));
  const pills = area.medicines ? meds.data : [];
  if (!canEdit && !all.length && !papers.data.length && !meds.data.length) redirect(`/app/person/${id}`);
  const page = `/app/person/${id}/care/${part}`;
  const [title, sub] = HEADS[part](name);
  const hidden = <><input type="hidden" name="person_id" value={id} /><input type="hidden" name="part" value={part} /><input type="hidden" name="area" value={area.name} /></>;
  const closed = part === "support" && canEdit ? await closedExtra(id, "support_plan") : null;
  const mood = area.name === "Mood", reactions = part === "food" && area.name === "Reactions";
  const allergy = (food: string) => allergies.data.find((a) => a.substance.toLowerCase() === food.toLowerCase());

  return (
    <>
      <Back href={care.own && isMe ? `/app/person/${id}/women` : `/app/person/${id}`} />
      <Head title={title} sub={sub} />
      <Message error={error} saved={saved ? "Saved." : removed && "Removed."} />
      <nav className="chips" aria-label="Part">
        {care.areas.map((a) => <Link key={a.name} className="chip" scroll={false} href={`${page}?area=${encodeURIComponent(a.name)}`} aria-current={a.name === area.name ? "true" : undefined}>{a.label ?? a.name}</Link>)}
      </nav>

      {mood && canEdit && (
        <form action={addEntry} className="stack">{hidden}
          <fieldset><legend>How are you today?</legend>
            <div className="chips even">{MOODS.map((m) => <label key={m} className="chip"><input type="radio" name="title" value={m} required />{m}</label>)}</div>
          </fieldset>
          <label className="field"><span>Anything you want to write</span><textarea name="detail" /></label>
          <When day="entry_date" label="Which day?" />
          <Submit>Save today</Submit>
        </form>
      )}
      {mood && here[0]?.title === "Hard" && <p className="message">Thank you for writing it down. You do not have to handle this alone. Talk to your doctor or midwife soon. If you feel unsafe, press “Get urgent help” now.</p>}

      <section>
        {here.map((e) => (
          <div key={e.id} className="line">
            <span><strong>{e.title}</strong><br /><span className="small muted">{[e.detail, e.entry_date && formatDate(e.entry_date), !care.own && e.author_name && `written by ${firstName(e.author_name)}`].filter(Boolean).join(", ")}</span>
              {reactions && canEdit && (
                <form action={foodAllergy}>
                  <input type="hidden" name="person_id" value={id} /><input type="hidden" name="food" value={e.title} />
                  {allergy(e.title)
                    ? <><span className="small">{e.title} is in {name}’s allergies.</span> <input type="hidden" name="take_off" value={allergy(e.title)!.id} /><button className="link">Take it off</button></>
                    : <><input type="hidden" name="reaction" value={e.detail ?? ""} /><span className="small">Add {e.title.toLowerCase()} to {name}’s allergies? It will show on the emergency card and pages.</span><br /><button className="link">Yes, add it</button></>}
                </form>
              )}
            </span>
            {canEdit && <form action={removeEntry}>{hidden}<input type="hidden" name="id" value={e.id} /><button className="link icon-only" aria-label={`Remove ${e.title}`}><X aria-hidden /></button></form>}
          </div>
        ))}
        {pills.map((m) => <div key={m.id} className="line"><span><strong>{m.local_name}</strong><br /><span className="small muted">{m.strength}</span></span></div>)}
        {marked.map((r) => <RecordRow key={r.id} record={r} note={isPlanned(r) ? "Planned" : undefined} />)}
        {!here.length && !pills.length && !marked.length && !mood && <p className="muted">Not recorded</p>}
        {area.hint && <p className="small muted">{area.hint}</p>}
      </section>

      {closed && (
        <ExtraClosed why={closed} extra="support_plan" comes="A support plan comes" name={name} from={p.from}>
          {all.length ? "Everything already written stays here. You can read it, delete it, and put it on a page for school." : "Allergies, medicines and the emergency card stay open on every plan."}
        </ExtraClosed>
      )}
      {canEdit && !mood && !closed && (
        <details open={!!error}>
          <summary className="btn">Write something down</summary>
          <form action={addEntry} className="stack">{hidden}
            <label className="field"><span>{area.ask}</span><input name="title" required maxLength={200} placeholder={area.example} /></label>
            {area.more && <label className="field"><span>{area.more}</span><textarea name="detail" /></label>}
            <label className="field"><span>Date</span><input type="date" name="entry_date" /></label>
            <Submit>Save</Submit>
          </form>
        </details>
      )}

      {part === "pcos" && <p className="note">SEEN never tells you that you have PCOS. Only a doctor can.</p>}
      {part === "sexual_health" && <p className="note">These records stay off every page and link unless you add them yourself.</p>}
      {canEdit && (
        <div className="stack">
          {part === "pcos" && <Link className="btn dark" href={`/app/visit?person=${id}&specialty=Gynaecologist`}>Prepare a visit</Link>}
          {part === "after_birth" && <Link className="btn dark" href={`/app/visit?person=${id}&specialty=Gynaecologist&part=after_birth`}>Prepare my check-up</Link>}
          {part === "support" && <Link className="btn dark" href={`/app/person/${id}/school`}>Make a page for school</Link>}
          {part !== "food" && <Link className="btn outline" href={`/app/add?person=${id}${care.own ? `&part=${part}` : ""}`}>Add a paper</Link>}
        </div>
      )}
      {part === "after_birth" && isMe && <Link className="btn urgent" href={`${page}/help`}>Get urgent help</Link>}
    </>
  );
}
