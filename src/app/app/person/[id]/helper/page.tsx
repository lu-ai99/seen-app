import { redirect } from "next/navigation";
import { Check, Lock } from "lucide-react";
import { Back, Head, Message, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPerson, getSharing, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { getLimits, helpersFull } from "@/lib/plan";
import { PlanFull } from "@/components/PlanFull";
import { addHelper, createInvite, endHelper } from "../../../actions";

export const metadata = { title: "A helper" };

export default async function Helper({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; ended?: string; error?: string }> }) {
  const { id } = await params;
  const { saved, ended, error } = await searchParams;
  const { canInviteFor } = await requireFamily();
  const { person, canEdit } = await getPerson(id);
  if (!canEdit || person.access === "owner") redirect("/app/family");
  const { othersFor, access, nameOf } = await getSharing();
  const name = firstName(person.full_name);
  const here = access.filter((a) => a.person_id === id);
  const helpers = here.filter((a) => a.level === "helper");
  const free = othersFor(person).filter((m) => !here.some((a) => a.user_id === m.user_id));
  const plan = await getLimits();
  const full = !!plan && !person.from && helpersFull(plan); // my plan says nothing about a person of another family
  const personId = <input type="hidden" name="person_id" value={id} />;

  return (
    <>
      <Back href={`/app/person/${id}`} />
      <Head title={`A helper for ${name}`} sub="A grandparent, nanny or someone you trust." />
      <Message error={error} saved={saved ? "Saved." : ended && `Ended. They can no longer open ${name}’s record.`} />
      {helpers.map((h) => (
        <div key={h.user_id} className="line">
          <span><strong>{nameOf(h.user_id)}</strong><br /><span className="small muted">Can read {name}’s record</span></span>
          <form action={endHelper}>{personId}<input type="hidden" name="member" value={h.user_id} /><Submit className="link" busy="Ending">End access</Submit></form>
        </div>
      ))}
      <div className="stack">
        <Point icon={Check} title={`They can read ${name}’s record`}>Allergies, medicines, who to call and more</Point>
        <Point icon={Lock} title="They see nobody else">Only {name}, and nothing private</Point>
        <Point icon={Lock} title="They cannot change or share it">You can end it at any time</Point>
      </div>
      {full && (
        <PlanFull title={plan.max_helpers ? "Your plan has no more room for helpers" : "Helpers come with Duo and Family"}>
          {helpers.length > 0 ? `Whoever helps with ${name} now can still read the record.` : "Your partner or the other parent can still join. They are not helpers."}
        </PlanFull>
      )}
      {!full && free.length > 0 && (
        <section>
          <h2>Already in your family</h2>
          {free.map((m) => (
            <div key={m.user_id} className="line"><strong>{nameOf(m.user_id)}</strong>
              <form action={addHelper}>{personId}<input type="hidden" name="member" value={m.user_id} /><Submit className="link">Make a helper</Submit></form></div>
          ))}
        </section>
      )}
      {!full && canInviteFor(person) && (
        <form action={createInvite} className="stack push">
          <input type="hidden" name="for" value="helper" /><input type="hidden" name="child" value={id} />
          <label className="field"><span>{helpers.length || free.length ? "Someone new" : "Their name"}</span><input name="label" required maxLength={80} placeholder="Their name" /></label>
          <Submit busy="Making it">Make the invitation</Submit>
        </form>
      )}
    </>
  );
}
