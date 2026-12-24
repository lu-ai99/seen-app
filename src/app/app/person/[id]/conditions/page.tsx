import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { PrivateSelect } from "@/components/fields";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { partLabel } from "@/lib/constants";
import { addCondition } from "../../../actions";

export const metadata = { title: "Conditions" };

export default async function Conditions({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const { saved, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  const { data, error: loadError } = await supabase.from("conditions").select("id, name, since, part, condition_items(count)").eq("person_id", id).order("created_at");
  if (loadError) throw new Error("Could not load the conditions");
  return (
    <>
      <Back href={isMe ? "/app/me" : `/app/person/${id}`} />
      <Head title="Long-term conditions" sub={`Everything about one condition in one place, whichever doctor ${isMe ? "you" : firstName(person.full_name)} saw.`} />
      <Message error={error} saved={saved && "Saved."} />
      <section>
        {data.map((c) => {
          const n = (c.condition_items as unknown as { count: number }[])[0]?.count ?? 0;
          return (
            <Link key={c.id} href={`/app/person/${id}/conditions/${c.id}`} className="record-row">
              <span className="row-text"><strong>{c.name}</strong><span>{[c.since && `Since ${c.since}`, n ? `${n} ${n === 1 ? "thing" : "things"} kept with it` : "Nothing kept with it yet", canEdit && c.part && `private: ${partLabel(c.part)}`].filter(Boolean).join(", ")}</span></span>
              <ChevronRight className="arrow" aria-hidden />
            </Link>
          );
        })}
        {!data.length && <p className="note">None written down.</p>}
      </section>
      {canEdit && (
        <details open={!!error || !data.length}><summary className="add">Add a condition</summary>
          <form action={addCondition} className="stack">
            <input type="hidden" name="person_id" value={id} /><input type="hidden" name="from" value="conditions" />
            <label className="field"><span>Condition, as the doctor wrote it</span><input name="name" required maxLength={200} placeholder="For example, asthma" /></label>
            <label className="field"><span>Since</span><input name="since" placeholder="For example, 2019" /></label>
            <PrivateSelect />
            <Submit>Save</Submit>
          </form>
        </details>
      )}
      <p className="small muted">A condition also shows on the emergency card, unless it is private.</p>
    </>
  );
}
