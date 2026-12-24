import Link from "next/link";
import { redirect } from "next/navigation";
import { X } from "lucide-react";
import { Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { When } from "@/components/LocalNow";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate, periodText, type Period } from "@/lib/constants";
import { addPeriod, endPeriod, removePeriod } from "../../../care-actions";

export const metadata = { title: "Periods" };

export default async function Periods({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string; saved?: string; removed?: string; error?: string }> }) {
  const { id } = await params;
  const { new: adding, saved, removed, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person: p, isMe, canEdit } = await getPerson(id);
  const page = `/app/person/${id}/periods`;
  const hidden = <input type="hidden" name="person_id" value={id} />;
  if (adding && canEdit) {
    return (
      <>
        <Back href={page} />
        <Head title="Add a period" sub="Fill in only what you want" />
        <Message error={error} />
        <form action={addPeriod} className="stack">{hidden}
          <When day="started_on" label="First day" />
          <label className="field"><span>Last day</span><input type="date" name="ended_on" /></label>
          {[["flow", "Flow", ["Light", "Medium", "Heavy"]], ["pain", "Pain", ["None", "Some", "Strong"]]].map(([key, label, choices]) => (
            <fieldset key={key as string}><legend>{label}</legend>
              <div className="chips even">{(choices as string[]).map((c) => <label key={c} className="chip"><input type="radio" name={key as string} value={c} />{c}</label>)}</div>
            </fieldset>
          ))}
          <label className="field"><span>How do you feel?</span><textarea name="feeling" /></label>
          <Submit>Save</Submit>
        </form>
      </>
    );
  }
  const { data, error: loadError } = await supabase.from("periods").select("*").eq("person_id", id).order("started_on", { ascending: false });
  if (loadError) throw new Error("Could not load the periods");
  if (!canEdit && !data.length) redirect(`/app/person/${id}`);
  const list = data as (Period & { id: string; feeling: string | null })[];
  return (
    <>
      <Back href={isMe ? `/app/person/${id}/women` : `/app/person/${id}`} />
      <Head title={isMe ? "My periods" : `${firstName(p.full_name)}’s periods`} sub={isMe ? "Your past dates, as you wrote them." : "Past dates, as they were written."} />
      <Message error={error} saved={saved ? "Saved." : removed && "Removed."} />
      <section>
        {list.map((d) => (
          <div key={d.id} className="line">
            <span><strong>{formatDate(d.started_on)}</strong><br /><span className="small muted">{[periodText(d), d.feeling].filter(Boolean).join(". ")}</span></span>
            {canEdit && <form action={removePeriod}>{hidden}<input type="hidden" name="id" value={d.id} /><button className="link icon-only" aria-label={`Remove ${formatDate(d.started_on)}`}><X aria-hidden /></button></form>}
          </div>
        ))}
        {!list.length && <p className="muted">Nothing written down yet</p>}
      </section>
      {canEdit && list[0] && !list[0].ended_on && (
        <details><summary className="link">It has ended</summary>
          <form action={endPeriod} className="stack">{hidden}<input type="hidden" name="id" value={list[0].id} />
            <When day="ended_on" label="Last day" /><Submit className="btn outline">Save the last day</Submit></form>
        </details>
      )}
      <p className="note">These dates are not for preventing pregnancy. SEEN does not predict fertile days.</p>
      {canEdit && (
        <div className="stack push">
          <Link className="btn" href={`${page}?new=1`}>Add a period</Link>
          {list.length > 0 && <Link className="btn outline" href={`/app/person/${id}/summary?periods=1`}>Add these to a page for my doctor</Link>}
        </div>
      )}
    </>
  );
}
