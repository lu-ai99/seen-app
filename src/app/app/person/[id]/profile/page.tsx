import { Fragment } from "react";
import Link from "next/link";
import { Image as ImageIcon, X } from "lucide-react";
import { Back, Fact, Head, Message, Tile } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { PrivateSelect } from "@/components/fields";
import { getPerson, photoUrl, requireFamily, saysMe } from "@/lib/family";
import { firstName } from "@/lib/names";
import { BLOOD_TYPES, formatDate, partLabel, todayIso } from "@/lib/constants";
import { ProfilePhoto } from "./ProfilePhoto";
import { saveInsurance } from "../../../care-actions";
import { addAllergy, addCondition, addGrowth, addMedication, removeItem, saveMedicineDays, updatePerson } from "../../../actions";

export const metadata = { title: "Profile" };

function Items({ title, add, table, personId, items, canEdit, children }: {
  title: string; add?: string; table: string; personId: string; canEdit: boolean; items: { id: string; text: string; sub?: string; more?: React.ReactNode }[]; children?: React.ReactNode;
}) {
  return (
    <section>
      <h2>{title}</h2>
      {items.map((i) => (
        <Fragment key={i.id}>
        <div className="line">
          <span><strong>{i.text}</strong>{i.sub && <><br /><span className="small muted">{i.sub}</span></>}</span>
          {canEdit && (
            <form action={removeItem}>
              <input type="hidden" name="table" value={table} /><input type="hidden" name="id" value={i.id} /><input type="hidden" name="person_id" value={personId} />
              <button className="link" aria-label={`Remove ${i.text}`} style={{ minWidth: 48, justifyContent: "center" }}><X aria-hidden /></button>
            </form>
          )}
        </div>
        {canEdit && i.more}
        </Fragment>
      ))}
      {!items.length && <p className="muted">None written down</p>}
      {canEdit && children && <details><summary className="link">{add}</summary>{children}</details>}
    </section>
  );
}

export default async function Profile({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; saved?: string; removed?: string; error?: string }>;
}) {
  const { id } = await params;
  const { edit, saved, removed, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person: p, isMe, canEdit } = await getPerson(id);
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

  const [allergies, meds, conditions, sizes, photo, details, pictures] = await Promise.all([
    supabase.from("allergies").select("*").eq("person_id", id).order("created_at"),
    supabase.from("medications").select("*").eq("person_id", id).order("created_at"),
    supabase.from("conditions").select("*").eq("person_id", id).order("created_at"),
    supabase.from("growth_measurements").select("height_cm, weight_kg").eq("person_id", id).order("measured_on", { ascending: false }).order("created_at", { ascending: false }),
    photoUrl(id),
    supabase.from("person_details").select("insurance_number, agreed_how, agreed_on").eq("person_id", id).maybeSingle(),
    supabase.from("health_pictures").select("id", { count: "exact", head: true }).eq("person_id", id),
  ]);
  if (allergies.error || meds.error || conditions.error || sizes.error || details.error) throw new Error("Could not load the profile");
  const personId = <input type="hidden" name="person_id" value={id} />;
  const none = "Not recorded";
  const medicine = (m: (typeof meds.data)[number]) => ({
    id: m.id as string, text: [m.local_name, m.strength].filter(Boolean).join(", "),
    sub: [m.started_on && `${m.is_current ? "Since" : "From"} ${formatDate(m.started_on)}`, m.stopped_on && `stopped ${formatDate(m.stopped_on)}`, m.generic_name && `Also called ${m.generic_name}`, m.country, m.part && `Private: ${partLabel(m.part)}`].filter(Boolean).join(", "),
    more: (
      <details><summary className="link" aria-label={`Dates of ${m.local_name}`}>{m.is_current ? "Add dates, or say it was stopped" : "Change the dates"}</summary>
        <form action={saveMedicineDays} className="stack">{personId}<input type="hidden" name="id" value={m.id} />
          <div className="two">
            <label className="field"><span>First day</span><input type="date" name="started_on" max={todayIso()} defaultValue={m.started_on ?? ""} /></label>
            <label className="field"><span>Last day</span><input type="date" name="stopped_on" max={todayIso()} defaultValue={m.stopped_on ?? ""} /></label>
          </div>
          <p className="small muted">Leave the last day empty if it is still taken. With a last day, it leaves the emergency card and its reminders in SEEN stop. An alarm in your own calendar stays until you delete it there.</p>
          <Submit>Save the dates</Submit>
        </form>
      </details>
    ),
  });
  const height = sizes.data.find((m) => m.height_cm)?.height_cm;
  const weight = sizes.data.find((m) => m.weight_kg)?.weight_kg;

  return (
    <>
      <Back href={isMe ? "/app/me" : `/app/person/${id}`} />
      <Head title={title} sub={canEdit ? "Fill in what you know. The rest can wait." : "Shared with you to read."} />
      <Message error={error} saved={saved ? "Saved." : removed && "Removed."} />

      <ProfilePhoto key={photo ? "photo" : "none"} familyId={p.family_id} personId={id} name={p.full_name} url={photo} canEdit={canEdit} />

      <section className="section">
        <h2>About</h2>
        <div className="tiles">
          <Fact label="Date of birth" wide={false}>{p.birth_date ? formatDate(p.birth_date) : none}</Fact>
          <Fact label="Country" wide={false}>{p.home_country ?? none}</Fact>
          <Fact label="Height" wide={false}>{height ? `${height} cm` : none}</Fact>
          <Fact label="Weight" wide={false}>{weight ? `${weight} kg` : none}</Fact>
          <Fact label="Blood type" wide={false}>{p.blood_type ?? none}</Fact>
          <Fact label="Sex" wide={false}>{p.sex === "female" ? "Female" : p.sex === "male" ? "Male" : none}</Fact>
        </div>
        {canEdit && (
          <details><summary className="link">Add height or weight</summary>
            <form action={addGrowth} className="stack">{personId}
              <input type="hidden" name="from" value="profile" />
              <div className="two">
                <label className="field"><span>Height, cm</span><input name="height_cm" inputMode="decimal" /></label>
                <label className="field"><span>Weight, kg</span><input name="weight_kg" inputMode="decimal" /></label>
              </div>
              <label className="field"><span>When?</span><input type="date" name="measured_on" max={todayIso()} defaultValue={todayIso()} /></label>
              <Submit>Save</Submit>
            </form>
          </details>
        )}
        {(height || weight) && <Link className="link" href={`/app/person/${id}/growth`}>See every measurement</Link>}
      </section>

      <Items title="Allergies" add="Add an allergy" table="allergies" personId={id} canEdit={canEdit} items={(allergies.data ?? []).map((a) => ({ id: a.id, text: a.substance, sub: a.reaction }))}>
        <form action={addAllergy} className="stack">{personId}
          <label className="field"><span>Allergic to</span><input name="substance" required /></label>
          <label className="field"><span>What happens</span><input name="reaction" /></label>
          <Submit>Save</Submit>
        </form>
      </Items>
      <Items title="Current medicines" add="Add a medicine" table="medications" personId={id} canEdit={canEdit}
        items={meds.data.filter((m) => m.is_current).map(medicine)}>
        <form action={addMedication} className="stack">{personId}
          <label className="field"><span>Name on the box</span><input name="local_name" required /></label>
          <label className="field"><span>Strength and how often, as printed</span><input name="strength" /></label>
          <label className="field"><span>Other name, if the box shows one</span><input name="generic_name" /></label>
          <label className="field"><span>Country it is from</span><input name="country" /></label>
          <label className="field"><span>First day, if you know it</span><input type="date" name="started_on" max={todayIso()} /></label>
          <PrivateSelect />
          <Submit>Save</Submit>
        </form>
      </Items>
      {meds.data.some((m) => !m.is_current) && <Items title="Medicines stopped" table="medications" personId={id} canEdit={canEdit} items={meds.data.filter((m) => !m.is_current).map(medicine)} />}
      <Items title="Conditions" add="Add a condition" table="conditions" personId={id} canEdit={canEdit} items={(conditions.data ?? []).map((c) => ({ id: c.id, text: c.name, sub: [c.since && `Since ${c.since}`, c.part && `Private: ${partLabel(c.part)}`].filter(Boolean).join(", ") }))}>
        <form action={addCondition} className="stack">{personId}
          <label className="field"><span>Condition</span><input name="name" required /></label>
          <label className="field"><span>Since</span><input name="since" placeholder="For example, 2019" /></label>
          <PrivateSelect />
          <Submit>Save</Submit>
        </form>
      </Items>

      <section className="section">
        <h2>Useful to have</h2>
        <div className="stack tight">
          <Fact label="Who to call in an emergency">{[p.emergency_contact_name, p.emergency_contact_phone].filter(Boolean).join("\n") || none}</Fact>
          {p.emergency_notes && <Fact label="Good to know in an emergency">{p.emergency_notes}</Fact>}
          {canEdit && <Fact label="Insurance number">{details.data?.insurance_number ?? none}</Fact>}
          {details.data?.agreed_how && <Fact label="How they agreed to this record">{details.data.agreed_how}{details.data.agreed_on ? `, ${formatDate(details.data.agreed_on)}` : ""}</Fact>}
        </div>
        {canEdit && (
          <details><summary className="link">{details.data?.insurance_number ? "Change the insurance number" : "Add an insurance number"}</summary>
            <form action={saveInsurance} className="stack">{personId}
              <label className="field"><span>Insurance number</span><input name="insurance_number" maxLength={100} defaultValue={details.data?.insurance_number ?? ""} /></label>
              <p className="small muted">It stays off the emergency card, every page and every link.</p>
              <Submit>Save</Submit>
            </form>
          </details>
        )}
        {(canEdit || !!pictures.count) && <Tile href={`/app/person/${id}/pictures`} wide icon={ImageIcon} title="Health pictures" sub={pictures.count ? `${pictures.count} kept` : "A rash, a swelling, anything to show a doctor"} />}
      </section>
      {canEdit && <Link className="btn" href={`/app/person/${id}/profile?edit=1`}>Edit details</Link>}
    </>
  );
}
