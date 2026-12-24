import Link from "next/link";
import { notFound } from "next/navigation";
import { X } from "lucide-react";
import { Back, Fact, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { When } from "@/components/LocalNow";
import { getPerson, isChild, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { NOTE_KINDS } from "@/lib/care";
import { clock, formatDate } from "@/lib/constants";
import { addNote, removeNote } from "../../../care-actions";

export const metadata = { title: "Notes" };
type Note = { id: string; kind: "medicine" | "event"; title: string; amount: string | null; detail: string | null; happened_on: string; happened_at: string | null; after_what: string | null; is_private: boolean; created_by: string | null; author_name: string | null; created_at: string };

export default async function Notes({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ show?: string; new?: string; saved?: string; removed?: string; error?: string }>;
}) {
  const { id } = await params;
  const { show, new: adding, saved, removed, error } = await searchParams;
  const { supabase, user } = await requireFamily();
  const { person: p, isMe, canEdit } = await getPerson(id);
  const canWrite = canEdit || p.access === "helper";
  const child = isChild(p), name = firstName(p.full_name), page = `/app/person/${id}/notes`;
  const [notes, meds] = await Promise.all([
    supabase.from("care_notes").select("*").eq("person_id", id).order("happened_on", { ascending: false }).order("happened_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(300),
    supabase.from("medications").select("id, local_name").eq("person_id", id).eq("is_current", true).order("created_at"),
  ]);
  if (notes.error || meds.error) throw new Error("Could not load the notes");
  const all = notes.data as Note[];
  if (!canWrite && !all.length) notFound();
  const names = [...new Set(meds.data.map((m) => m.local_name as string))];
  const when = (n: Note) => [formatDate(n.happened_on), clock(n.happened_at)].filter(Boolean).join(", ");
  const privately = child && canEdit && <label className="switch">Hide it from a helper<input type="checkbox" name="is_private" /></label>;
  const hidden = <input type="hidden" name="person_id" value={id} />;

  if (adding === "medicine" && canWrite) {
    return (
      <>
        <Back href={page} />
        <Head title={isMe ? "I took a medicine" : `${name} took a medicine`} sub="Write it down now, so nobody has to remember" />
        <Message error={error} />
        <form action={addNote} className="stack">{hidden}<input type="hidden" name="kind" value="medicine" />
          <fieldset><legend>Which medicine?</legend>
            <div className="chips">
              {names.map((n) => <label key={n} className="chip"><input type="radio" name="medicine" value={n} required />{n}</label>)}
              <label className="chip"><input type="radio" name="medicine" value="other" required defaultChecked={!names.length} />Another one</label>
            </div>
          </fieldset>
          <label className="field other"><span>Its name</span><input name="other" maxLength={200} /></label>
          <label className="field"><span>How much?</span><input name="amount" maxLength={200} placeholder="For example, one tablet" /></label>
          <When day="happened_on" time="happened_at" />
          {privately}
          <p className="note">SEEN keeps what you write. It never says how much to take or when to take more. Follow the label or ask a doctor or pharmacist.</p>
          <Submit>Save</Submit>
        </form>
      </>
    );
  }
  if (adding === "event" && canWrite) {
    return (
      <>
        <Back href={page} />
        <Head title="Something happened" sub="Pick one, then say it in your own words" />
        <p className="message problem">Trouble breathing, or a swollen face or throat? Get emergency help now. Do not wait for the app.</p>
        <Message error={error} />
        <form action={addNote} className="stack">{hidden}<input type="hidden" name="kind" value="event" />
          <fieldset><legend>What was it?</legend>
            <div className="chips">{NOTE_KINDS[child ? "child" : "adult"].map((k, i) => <label key={k} className="chip"><input type="radio" name="what_kind" value={k} defaultChecked={!i} />{k}</label>)}</div>
          </fieldset>
          <label className="field"><span>What happened?</span><textarea name="what" required maxLength={200} /></label>
          <When day="happened_on" time="happened_at" />
          <fieldset><legend>Did it start after a medicine?</legend>
            <div className="chips">
              <label className="chip"><input type="radio" name="after" value="" defaultChecked />No</label>
              {names.map((n) => <label key={n} className="chip"><input type="radio" name="after" value={n} />{n}</label>)}
            </div>
          </fieldset>
          <p className="small muted">SEEN keeps them side by side. Only a doctor can say what caused it.</p>
          {privately}
          <Submit>Save</Submit>
        </form>
      </>
    );
  }

  const last = all.find((n) => n.kind === "medicine");
  const list = show ? all.filter((n) => n.kind === show) : all;
  const mine = [...all].filter((n) => n.created_by === user.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0];
  return (
    <>
      <Back href={isMe ? "/app/me" : `/app/person/${id}`} />
      <Head title={isMe ? "My notes" : `${name}’s notes`} sub={isMe ? "Only you can see these, unless you share them." : child ? "Both parents and a helper can see these." : canEdit ? "Seen only by those who keep this record." : "Shared with you to read."} />
      <Message error={error} saved={saved ? "Saved." : removed && "The note is gone."} />
      {last && <Fact label="Last medicine written down" tone="tint">{last.title}, {(last.amount ?? "amount not recorded").toLowerCase()}{"\n"}{when(last)}</Fact>}
      {all.length > 0 && (
        <nav className="chips" aria-label="Kind of note">
          {[["", "All"], ["medicine", "Medicines"], ["event", "What happened"]].map(([k, l]) => <Link key={k} className="chip" href={k ? `${page}?show=${k}` : page} aria-current={(show ?? "") === k ? "true" : undefined}>{l}</Link>)}
        </nav>
      )}
      <section>
        {list.map((n) => (
          <div key={n.id} className="line">
            <span><strong>{n.title}</strong><br /><span className="small muted">
              {[n.kind === "medicine" ? n.amount ?? "Amount not recorded" : n.detail, n.after_what && `after ${n.after_what}`, when(n), !isMe && `written by ${n.created_by === user.id ? "you" : n.author_name ?? (child ? "a helper" : "someone else")}`, child && n.is_private && "hidden from a helper"].filter(Boolean).join(", ")}
            </span></span>
            {canEdit && n.id !== mine?.id && (
              <form action={removeNote}>{hidden}<input type="hidden" name="id" value={n.id} /><button className="link icon-only" aria-label={`Remove ${n.title}`}><X aria-hidden /></button></form>
            )}
          </div>
        ))}
        {!list.length && <div className="note"><strong>Nothing written down yet</strong><br />Use the buttons below when a medicine is taken or something happens. It helps you tell the doctor later.</div>}
      </section>
      {canWrite && (
        <div className="stack push">
          <Link className="btn" href={`${page}?new=medicine`}>{isMe ? "I took a medicine" : `${name} took a medicine`}</Link>
          <Link className="btn dark" href={`${page}?new=event`}>Something happened</Link>
          {mine && <form action={removeNote}>{hidden}<input type="hidden" name="id" value={mine.id} /><Submit className="link" busy="Taking it back">Take back my last note</Submit></form>}
        </div>
      )}
    </>
  );
}
