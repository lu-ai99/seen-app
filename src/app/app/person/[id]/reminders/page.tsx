import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { AddLink, Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { When } from "@/components/LocalNow";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { googleLink } from "@/lib/calendar";
import { WEEKDAYS, medicineEvents, whenText, type Reminder } from "@/lib/reminders";
import { formatDate } from "@/lib/constants";
import { changeReminder, addReminder } from "../../../care-actions";
import { TimeFields } from "./TimeFields";
import { closedExtra } from "@/lib/plan";
import { ExtraClosed } from "@/components/ExtraClosed";

export const metadata = { title: "Reminders" };

export default async function Reminders({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string; saved?: string; changed?: string; error?: string }> }) {
  const { id } = await params;
  const { new: adding, saved, changed, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person: p, isMe } = await getPerson(id);
  const page = `/app/person/${id}/reminders`, name = firstName(p.full_name);
  const meds = await supabase.from("medications").select("id, local_name, strength, is_current").eq("person_id", id).order("created_at");
  if (meds.error) throw new Error("Could not load the medicines");
  const current = meds.data.filter((m) => m.is_current);
  const hidden = <input type="hidden" name="person_id" value={id} />;

  const closed = isMe ? null : await closedExtra(id, "reminders_others");

  if (adding && !closed) {
    return (
      <>
        <Back href={page} />
        <Head title="Add a reminder" sub="Copy the times from the box or the prescription." />
        <Message error={error} />
        <form action={addReminder} className="stack">{hidden}
          <fieldset><legend>Which medicine?</legend>
            <div className="chips">
              {current.map((m) => <label key={m.id} className="chip"><input type="radio" name="medicine" value={m.id} required />{m.local_name}</label>)}
              <label className="chip"><input type="radio" name="medicine" value="other" required defaultChecked={!current.length} />Another one</label>
            </div>
          </fieldset>
          <label className="field other"><span>Its name</span><input name="other" maxLength={200} /></label>
          <TimeFields />
          <fieldset><legend>Which days?</legend>
            <div className="chips">{WEEKDAYS.map((d, i) => <label key={d} className="chip"><input type="checkbox" name="day" value={i + 1} defaultChecked />{d}</label>)}</div>
          </fieldset>
          <When day="starts_on" label="First day" />
          <label className="field"><span>Last day, if there is one</span><input type="date" name="ends_on" /></label>
          <p className="note">SEEN reminds you of the times you write here. It never says how much to take or when to take more.</p>
          <Submit>Save</Submit>
        </form>
      </>
    );
  }

  const { data, error: loadError } = await supabase.from("reminders").select("*").eq("person_id", id).eq("kind", "medicine").order("created_at");
  if (loadError) throw new Error("Could not load the reminders");
  // A medicine that is no longer taken does not ring
  const list = (data as Reminder[]).filter((r) => !r.medication_id || current.some((m) => m.id === r.medication_id));
  if (!list.length && !changed && !error && !closed) redirect(`${page}?new=1`);
  const change = (r: Reminder, to: string, label: string) => <form action={changeReminder}>{hidden}<input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value={to} /><button className="link">{label}</button></form>;
  return (
    <>
      <Back href={isMe ? "/app/me" : `/app/person/${id}`} />
      <Head title="Medicine reminders" sub={isMe ? "Only you can see these." : `For ${name}’s medicines. Only you can see these.`} />
      <Message error={error} saved={saved ? "Saved. Add it to your calendar, so your phone rings." : changed && (changed === "remove" ? "Removed. Take it out of your calendar too." : changed === "off" ? "Turned off here. Take it out of your calendar too." : "Turned on.")} />
      {list.map((r) => (
        <div key={r.id} className={`fact ${r.is_on ? "tint" : "grey"}`}>
          <div>{r.title}</div>
          <p className="small">{whenText(r)}{r.ends_on ? `, until ${formatDate(r.ends_on)}` : ""}{r.is_on ? "" : ". Turned off"}</p>
          {r.is_on && (
            <details open={saved === r.id}>
              <summary className="link"><CalendarPlus aria-hidden />Ring on my phone</summary>
              <div className="stack">
                <p className="small">Your calendar will only say “Reminder”, because other people may see it.</p>
                <a className="btn outline" href={`/app/reminders/${r.id}`}>Apple, Outlook or another calendar</a>
                {medicineEvents(r, false).map((e) => <a key={e.uid} className="btn outline" href={googleLink(e)} target="_blank" rel="noreferrer">Google Calendar, {e.time}</a>)}
                <a className="link" href={`/app/reminders/${r.id}?named=1`}>Use the medicine’s name instead</a>
              </div>
            </details>
          )}
          <div className="line">{change(r, r.is_on ? "off" : "on", r.is_on ? "Turn it off" : "Turn it on")}{change(r, "remove", "Remove")}</div>
        </div>
      ))}
      {closed ? (
        <ExtraClosed why={closed} extra="reminders_others" comes="Reminders for people you look after come" name={name} from={p.from}>
          {list.length ? "Reminders you already set keep working. " : ""}Reminders for yourself are open on every plan.
        </ExtraClosed>
      ) : <AddLink href={`${page}?new=1`}>Add a reminder</AddLink>}
      <p className="small muted">The web app cannot ring by itself. Your calendar does it, on any phone. <Link href="/app">Today’s times</Link> also show on your first screen.</p>
    </>
  );
}
