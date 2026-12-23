import Link from "next/link";
import { X } from "lucide-react";
import { Back, Fact, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPerson, requireFamily, saysMe } from "@/lib/family";
import { firstName } from "@/lib/names";
import { BLOOD_TYPES, formatDate, todayIso } from "@/lib/constants";
import { addAllergy, addCondition, addMedication, removeItem, updatePerson } from "../../../actions";

export const metadata = { title: "Profile" };

function Items({ title, add, table, personId, items, canEdit, children }: {
  title: string; add: string; table: string; personId: string; canEdit: boolean; items: { id: string; text: string; sub?: string }[]; children: React.ReactNode;
}) {
  return (
    <section>
      <h2>{title}</h2>
      {items.map((i) => (
        <div key={i.id} className="line">
          <span><strong>{i.text}</strong>{i.sub && <><br /><span className="small muted">{i.sub}</span></>}</span>
          {canEdit && (
            <form action={removeItem}>
              <input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={i.id} /><input type="hidden" name="person_id" value={personId} />
              <button className="link" aria-label={`Remove ${i.text}`} style={{ minWidth: 48, justifyContent: "center" }}><X aria-hidden /></button>
            </form>
          )}
        </div>
      ))}
      {!items.length && <p className="muted">None written down</p>}
      {canEdit && <details><summary className="link">{add}</summary>{children}</details>}
    </section>
  );
}

export default async function Profile({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; saved?: string; removed?: string; error?: string }>;
}) {
  const { id } = await params;
  const { edit, saved, removed, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();
  const { person: p, isMe } = await getPerson(id);
  const title = isMe ? "My profile" : `${firstName(p.full_name)}’s profile`;

  if (edit && canEdit) {
    return (
      <>
        <Back href={`/app/person/${id}/profile`} />
        <Head title="Edit details" sub="Leave anything you don’t know empty." />
        <Message error={error} />
        <form action={updatePerson} className="stack">
          <input type="hidden" name="person_id" value={id} />
          <label className="field"><span>Name</span><input name="full_name" required maxLength={120} defaultValue={p.full_name} /></label>
          {!saysMe(p) && <label className="field"><span>Who they are to you</span><input name="relationship" defaultValue={p.relationship ?? ""} /></label>}
          <label className="field"><span>Date of birth</span><input type="date" name="birth_date" max={todayIso()} defaultValue={p.birth_date ?? ""} /></label>
          <label className="field"><span>Country</span><input name="home_country" defaultValue={p.home_country ?? ""} /></label>
          <fieldset><legend>Sex</legend>
            <div className="chips">
              {[["female", "Female"], ["male", "Male"], ["", "Not recorded"]].map(([v, l]) => <label key={v} className="chip"><input type="radio" name="sex" value={v} defaultChecked={(p.sex ?? "") === v} />{l}</label>)}
            </div>
          </fieldset>
          <fieldset><legend>Blood type</legend>
            <div className="chips">
              {[...BLOOD_TYPES, ""].map((b) => <label key={b} className="chip"><input type="radio" name="blood_type" value={b} defaultChecked={(p.blood_type ?? "") === b} />{b || "I don’t know"}</label>)}
            </div>
          </fieldset>
          <p className="small muted">Copy it from a blood test or a card. Please don’t guess.</p>
          <label className="field"><span>Who to call in an emergency</span><input name="emergency_contact_name" defaultValue={p.emergency_contact_name ?? ""} /></label>
          <label className="field"><span>Their phone</span><input name="emergency_contact_phone" type="tel" defaultValue={p.emergency_contact_phone ?? ""} /></label>
          <label className="field"><span>Good to know in an emergency</span><textarea name="emergency_notes" defaultValue={p.emergency_notes ?? ""} placeholder="For example, has a pacemaker" /></label>
          <Submit>Save</Submit>
        </form>
      </>
    );
  }

  const [allergies, meds, conditions] = await Promise.all([
    supabase.from("allergies").select("*").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("*").eq("person_id", id).eq("is_current", true).order("created_at"),
    supabase.from("conditions").select("*").eq("person_id", id).order("created_at"),
  ]);
  if (allergies.error || meds.error || conditions.error) throw new Error("Could not load the profile");
  const personId = <input type="hidden" name="person_id" value={id} />;
  const none = "Not recorded";

  return (
    <>
      <Back href={isMe ? "/app/me" : `/app/person/${id}`} />
      <Head title={title} sub="Fill in what you know. The rest can wait." />
      <Message error={error} saved={saved ? "Saved." : removed && "Removed."} />

      <Items title="Allergies" add="Add an allergy" table="allergies" personId={id} canEdit={canEdit} items={(allergies.data ?? []).map((a) => ({ id: a.id, text: a.substance, sub: a.reaction }))}>
        <form action={addAllergy} className="stack">{personId}
          <label className="field"><span>Allergic to</span><input name="substance" required /></label>
          <label className="field"><span>What happens</span><input name="reaction" /></label>
          <Submit>Save</Submit>
        </form>
      </Items>
      <Items title="Current medicines" add="Add a medicine" table="medications" personId={id} canEdit={canEdit}
        items={(meds.data ?? []).map((m) => ({ id: m.id, text: [m.local_name, m.strength].filter(Boolean).join(", "), sub: [m.generic_name && `Also called ${m.generic_name}`, m.country].filter(Boolean).join(", ") }))}>
        <form action={addMedication} className="stack">{personId}
          <label className="field"><span>Name on the box</span><input name="local_name" required /></label>
          <label className="field"><span>Strength and how often, as printed</span><input name="strength" /></label>
          <label className="field"><span>Other name, if the box shows one</span><input name="generic_name" /></label>
          <label className="field"><span>Country it is from</span><input name="country" /></label>
          <Submit>Save</Submit>
        </form>
      </Items>
      <Items title="Conditions" add="Add a condition" table="conditions" personId={id} canEdit={canEdit} items={(conditions.data ?? []).map((c) => ({ id: c.id, text: c.name, sub: c.since && `Since ${c.since}` }))}>
        <form action={addCondition} className="stack">{personId}
          <label className="field"><span>Condition</span><input name="name" required /></label>
          <label className="field"><span>Since</span><input name="since" placeholder="For example, 2019" /></label>
          <Submit>Save</Submit>
        </form>
      </Items>

      <section className="section">
        <h2>About</h2>
        <div className="tiles">
          <Fact label="Name">{p.full_name}</Fact>
          <Fact label="Date of birth" wide={false}>{p.birth_date ? formatDate(p.birth_date) : none}</Fact>
          <Fact label="Country" wide={false}>{p.home_country ?? none}</Fact>
          <Fact label="Blood type" wide={false}>{p.blood_type ?? none}</Fact>
          <Fact label="Sex" wide={false}>{p.sex === "female" ? "Female" : p.sex === "male" ? "Male" : none}</Fact>
          <Fact label="Who to call in an emergency">{[p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join("\n") || none}</Fact>
          {p.emergency_notes && <Fact label="Good to know in an emergency">{p.emergency_notes}</Fact>}
        </div>
      </section>
      {canEdit && <Link className="btn" href={`/app/person/${id}/profile?edit=1`}>Edit details</Link>}
    </>
  );
}
