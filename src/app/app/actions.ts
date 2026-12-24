"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPeople, requireFamily, switchOnWomenPart, type Person } from "@/lib/family";
import { LINK_SECTIONS, MAX_PICKED, SPECIALTIES, PAPER_PARTS, PRIVATE_PARTS, RECORD_TYPES, SHARE_LEVELS, daysFrom, packVisitNotes, todayIso } from "@/lib/constants";
import { isTime } from "@/lib/calendar";
import { planRefusal } from "@/lib/plan";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;
const need = (f: FormData, k: string) => str(f, k) ?? "";

/** Back to a screen with one line about what happened. */
function back(path: string, note: Record<string, string>): never {
  const [base, hash] = path.split("#");
  const [route, query] = base.split("?");
  const params = new URLSearchParams(query);
  for (const [k, v] of Object.entries(note)) params.set(k, v);
  redirect(`${route}?${params}${hash ? "#" + hash : ""}`);
}
const failed = (path: string, message = "That was not saved. Please try again.") => back(path, { error: message });

/** People ids come from the browser, so check this person may be changed before using one. The database checks again.
    What is saved about a person always goes into that person's own family, never into "my" family. */
async function requireEditable(id: string, path: string) {
  const family = await requireFamily();
  const { people } = await getPeople();
  const person = people.find((p) => p.id === id) ?? failed(path, "We could not find that person.");
  if (!person.canEdit) failed(path, "You can read this record, but not change it.");
  return { ...family, person, familyId: person.family_id };
}

function done(path: string, note: Record<string, string> = { saved: "1" }): never {
  revalidatePath("/app", "layout");
  back(path, note);
}

const part = (f: FormData) => PAPER_PARTS.find((p) => p.value === str(f, "part"))?.value ?? null;

const privateParts = (f: FormData) => PRIVATE_PARTS.map((p) => p.value).filter((p) => f.getAll("private").includes(p));

const recordType = (t: string | null) => (RECORD_TYPES.some((r) => r.value === t) ? t! : "other");

/** A decimal typed by hand; "14,1" is as good as "14.1". */
function decimal(f: FormData, k: string, max: number) {
  const raw = str(f, k);
  if (!raw) return null;
  const n = Number(raw.replace(",", ".").replace(/\s*(kg|cm)$/i, ""));
  return Number.isFinite(n) && n > 0 && n < max ? n : NaN;
}

// ---------- People ----------

export async function addPerson(formData: FormData) {
  const kind = str(formData, "kind") ?? "other";
  const form = `/app/people/new?kind=${encodeURIComponent(kind)}`;
  const { supabase, home } = await requireFamily();
  if (!home.canAdd) failed(form, "You can’t add people to this family.");
  const agreed = str(formData, "agreed_how");
  if (kind === "parent" && !agreed) failed(form, "Please say how they agreed.");
  const full_name = str(formData, "full_name") ?? failed(form, "Please write a name.");
  const { data, error } = await supabase.from("people").insert({
    family_id: home.id, full_name, birth_date: str(formData, "birth_date"), home_country: str(formData, "home_country"),
    relationship: str(formData, "relationship") ?? (kind === "child" ? "Child" : kind === "parent" ? "Parent" : null),
  }).select("id").single();
  if (error) failed(form, planRefusal(error));
  if (agreed) {
    const { error: agreedError } = await supabase.from("person_details").insert({ family_id: home.id, person_id: data!.id, agreed_how: agreed.slice(0, 200), agreed_on: todayIso() });
    if (agreedError) {
      // No record without the agreement written down
      await supabase.from("people").delete().eq("id", data!.id);
      failed(form);
    }
  }
  done(`/app/person/${data!.id}`);
}

export async function updatePerson(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/profile`;
  const form = `${page}?edit=1`;
  const { supabase, user, person } = await requireEditable(id, form);
  const full_name = str(formData, "full_name") ?? failed(form, "Please write a name.");
  const sex = str(formData, "sex");
  const { error } = await supabase.from("people").update({
    full_name, birth_date: str(formData, "birth_date"), home_country: str(formData, "home_country"),
    sex: sex === "female" || sex === "male" ? sex : null, blood_type: str(formData, "blood_type"),
    emergency_contact_name: str(formData, "emergency_contact_name"), emergency_contact_phone: str(formData, "emergency_contact_phone"),
    emergency_notes: str(formData, "emergency_notes"),
    ...(formData.has("relationship") ? { relationship: str(formData, "relationship") } : {}),
  }).eq("id", id);
  if (error) failed(form);
  const { me } = await getPeople();
  if (me?.id === id && full_name !== person.full_name) {
    await supabase.from("profiles").update({ display_name: full_name, updated_at: new Date().toISOString() }).eq("user_id", user.id);
  }
  done(page);
}

// ---------- Records ----------

type SaveResult = { error?: string; id?: string };

/** Called from the add-papers form after the photo has gone straight to private storage. */
export async function addRecord(formData: FormData): Promise<SaveResult> {
  const { supabase, user } = await requireFamily();
  const { people } = await getPeople();
  const person_id = need(formData, "person_id");
  const person = people.find((p) => p.id === person_id && p.canEdit);
  if (!person) return { error: "Choose who this paper is for." };
  const title = str(formData, "title");
  if (!title) return { error: "Please give the paper a name." };
  const file_path = str(formData, "file_path");
  if (file_path && !file_path.startsWith(`${person.family_id}/`)) return { error: "That photo could not be used. Please choose it again." };

  let pregnancy_id = str(formData, "pregnancy_id");
  if (pregnancy_id) {
    const { data } = await supabase.from("pregnancies").select("id").eq("id", pregnancy_id).eq("person_id", person_id).maybeSingle();
    pregnancy_id = data?.id ?? null;
  }
  const doctor = await findDoctor(str(formData, "doctor_id"));
  const { data, error } = await supabase.from("records").insert({
    family_id: person.family_id, person_id, pregnancy_id, title: title.slice(0, 200), file_path, created_by: user.id,
    type: recordType(str(formData, "type")), record_date: str(formData, "record_date"), country: str(formData, "country"),
    provider: str(formData, "provider") ?? outsider(doctor, person), notes: str(formData, "notes"), part: part(formData),
    doctor_id: linked(doctor, person), specialty: doctor?.specialty ?? str(formData, "specialty") ?? (pregnancy_id ? "Gynaecologist" : null),
  }).select("id").single();
  if (error) return { error: planRefusal(error, person) ?? "That was not saved. Please try again." };
  revalidatePath("/app", "layout");
  return { id: data.id };
}

async function findDoctor(id: string | null) {
  if (!id) return null;
  const { supabase } = await requireFamily();
  const { data } = await supabase.from("doctors").select("id, family_id, name, specialty").eq("id", id).maybeSingle();
  return data as Doctor | null;
}

type Doctor = { id: string; family_id: string; name: string; specialty: string | null };
/** A doctor on my list can only be linked to people of the same family. For anyone else, the name and specialty are written down instead. */
const linked = (d: Doctor | null, p: Person) => (d?.family_id === p.family_id ? d.id : null);
const outsider = (d: Doctor | null, p: Person) => (d && !linked(d, p) ? d.name : null);

export async function updateRecord(formData: FormData) {
  const id = need(formData, "id");
  const page = `/app/record/${id}`;
  const form = `${page}?edit=1`;
  const { supabase } = await requireFamily();
  const title = str(formData, "title") ?? failed(form, "Please give the paper a name.");
  const { data: record } = await supabase.from("records").select("person_id").eq("id", id).maybeSingle();
  const { person } = await requireEditable(record?.person_id ?? "", form);
  const doctor = await findDoctor(str(formData, "doctor_id"));
  const { data, error } = await supabase.from("records").update({
    title: title.slice(0, 200), type: recordType(str(formData, "type")), record_date: str(formData, "record_date"),
    country: str(formData, "country"), provider: str(formData, "provider") ?? outsider(doctor, person), notes: str(formData, "notes"), part: part(formData),
    doctor_id: linked(doctor, person), specialty: doctor?.specialty ?? str(formData, "specialty"),
  }).eq("id", id).select("id");
  if (error || !data?.length) failed(form);
  done(page);
}

/** A deleted record waits in the bin for 30 days, see /app/data. */
export async function deleteRecord(formData: FormData) {
  const id = need(formData, "id");
  const { supabase } = await requireFamily();
  const { data: personId, error } = await supabase.rpc("bin_record", { rid: id });
  if (error) failed(`/app/record/${id}`, "That was not deleted. Please try again.");
  done(`/app/history?person=${personId}`, { deleted: "1" });
}

/** Deletes one record in the bin for good, with its papers. */
export async function deleteForGood(formData: FormData) {
  const { supabase } = await requireFamily();
  const { data: papers, error } = await supabase.rpc("empty_bin", { rid: need(formData, "id") });
  if (error) failed("/app/data", "It was not deleted. Please try again.");
  if (papers.length) await supabase.storage.from("records").remove(papers);
  done("/app/data", { gone: "1" });
}

export async function restoreRecord(formData: FormData) {
  const { supabase } = await requireFamily();
  const { error } = await supabase.rpc("restore_record", { rid: need(formData, "id") });
  if (error) failed("/app/data", "It could not be brought back. Please try again.");
  done("/app/data", { restored: "1" });
}

/** Papers go first: storage can only remove them while their owner can still sign in. Trying again after a failure is safe. */
export async function deleteAccount(formData: FormData) {
  const page = "/app/data/delete";
  if (str(formData, "confirm") !== "on") failed(page, "Please tick the box first.");
  const { supabase } = await requireFamily();
  const problem = "Your account was not deleted. Please try again.";
  const { data: papers, error } = await supabase.rpc("prepare_account_deletion");
  if (error) failed(page, problem);
  for (let i = 0; i < papers.length; i += 500) {
    const { error: paperError } = await supabase.storage.from("records").remove(papers.slice(i, i + 500));
    if (paperError) failed(page, problem);
  }
  // The database checks that no paper is left before it deletes anything else
  const { error: deleteError } = await supabase.rpc("delete_my_account");
  if (deleteError) failed(page, problem);
  await supabase.auth.signOut({ scope: "local" });
  redirect("/?deleted=1");
}

// ---------- Visits ----------

export async function saveVisit(formData: FormData) {
  const personId = need(formData, "person_id");
  const id = str(formData, "id");
  const form = `/app/visit?person=${personId}${id ? `&id=${id}` : ""}`;
  const { supabase, familyId, user, person } = await requireEditable(personId, form);
  const when = str(formData, "record_date");
  if (!when || when < todayIso()) failed(form, "Choose the day of the visit, today or later.");
  const doctor = await findDoctor(str(formData, "doctor_id"));
  const fields = {
    title: (doctor?.name ?? str(formData, "specialty") ?? "Doctor visit").slice(0, 200), record_date: when,
    visit_time: isTime(str(formData, "visit_time")) ? str(formData, "visit_time") : null, ...(id ? {} : { part: part(formData) }),
    doctor_id: linked(doctor, person), specialty: doctor?.specialty ?? str(formData, "specialty"),
    notes: packVisitNotes({
      reason: str(formData, "reason"), sideEffect: str(formData, "side_effect"), question: str(formData, "question"), missing: str(formData, "missing"),
    }),
  };
  const { data, error } = id
    ? await supabase.from("records").update(fields).eq("id", id).eq("person_id", personId).eq("type", "visit").select("id")
    : await supabase.from("records").insert({ ...fields, family_id: familyId, person_id: personId, type: "visit", created_by: user.id }).select("id");
  if (error || !data?.length) failed(form, planRefusal(error, person));
  // My own reminder for this visit. The phone rings from the calendar, and later from the phone app.
  const visitId = data![0].id;
  const before = [120, 1440].filter((m) => formData.getAll("remind").includes(String(m)));
  const mine = () => supabase.from("reminders");
  if (!before.length) await mine().delete().eq("record_id", visitId).eq("user_id", user.id);
  else {
    // One that is already set is changed, not made again, so it stays when the plan no longer opens new ones
    const changed = await mine().update({ title: fields.title, minutes_before: before }).eq("record_id", visitId).eq("user_id", user.id).select("id");
    const { error: remindError } = changed.error || changed.data.length ? changed
      : await mine().insert({ family_id: familyId, person_id: personId, kind: "visit", title: fields.title, record_id: visitId, minutes_before: before });
    const refused = planRefusal(remindError, person);
    if (refused) done(`/app/person/${personId}/summary`, { visit: visitId, error: `The visit is saved, without a reminder. ${refused}` });
    if (remindError) failed(`/app/visit?person=${personId}&id=${visitId}`, "The visit is saved, but the reminder is not. Please save it again.");
  }
  done(`/app/person/${personId}/summary`, { saved: "1", visit: data![0].id });
}

// ---------- Medicines, conditions, allergies, growth ----------

/** A day someone may leave empty. It cannot be later than today, give or take a day for where they are. */
function pastDay(formData: FormData, key: string, page: string) {
  const day = str(formData, key);
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || day > daysFrom(todayIso(), 1))) failed(page, "Please check the date. It cannot be in the future.");
  return day;
}

export async function addMedication(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/profile`;
  const { supabase, familyId } = await requireEditable(id, page);
  const local_name = str(formData, "local_name") ?? failed(page, "Please write the medicine’s name.");
  const started_on = pastDay(formData, "started_on", page);
  const { error } = await supabase.from("medications").insert({
    family_id: familyId, person_id: id, local_name, country: str(formData, "country"),
    generic_name: str(formData, "generic_name"), strength: str(formData, "strength"), part: part(formData), started_on,
  });
  if (error) failed(page);
  done(page);
}

/** A last day means it was stopped. Emptying it puts the medicine back with the ones taken now. */
export async function saveMedicineDays(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/profile`;
  const { supabase } = await requireEditable(id, page);
  const started_on = pastDay(formData, "started_on", page), stopped_on = pastDay(formData, "stopped_on", page);
  if (started_on && stopped_on && stopped_on < started_on) failed(page, "The last day is before the first day. Please check the two dates.");
  const { data, error } = await supabase.from("medications").update({ started_on, stopped_on, is_current: !stopped_on }).eq("id", need(formData, "id")).eq("person_id", id).select("id");
  if (error || !data?.length) failed(page);
  done(page);
}

export async function addCondition(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/${str(formData, "from") === "conditions" ? "conditions" : "profile"}`;
  const { supabase, familyId } = await requireEditable(id, page);
  const name = str(formData, "name") ?? failed(page, "Please write the condition.");
  const { error } = await supabase.from("conditions").insert({ family_id: familyId, person_id: id, name, since: str(formData, "since"), part: part(formData) });
  if (error) failed(page);
  done(page);
}

export async function addAllergy(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/profile`;
  const { supabase, familyId } = await requireEditable(id, page);
  const substance = str(formData, "substance") ?? failed(page, "Please write the allergy.");
  const { error } = await supabase.from("allergies").insert({ family_id: familyId, person_id: id, substance, reaction: str(formData, "reaction") });
  if (error) failed(page);
  done(page);
}

export async function addGrowth(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/${str(formData, "from") === "profile" ? "profile" : "growth"}`;
  const { supabase, familyId, person } = await requireEditable(id, page);
  const weight_kg = decimal(formData, "weight_kg", 400), height_cm = decimal(formData, "height_cm", 260), head_cm = decimal(formData, "head_cm", 90);
  const numbers = [weight_kg, height_cm, head_cm];
  if (numbers.some(Number.isNaN)) failed(page, "Please check the numbers. Write them like 14.1.");
  if (numbers.every((n) => n === null)) failed(page, "Write at least one measurement.");
  const { error } = await supabase.from("growth_measurements").insert({
    family_id: familyId, person_id: id, measured_on: str(formData, "measured_on") ?? todayIso(), weight_kg, height_cm, head_cm,
  });
  if (error) failed(page, planRefusal(error, person));
  done(page);
}

export async function removeItem(formData: FormData) {
  const table = need(formData, "table");
  const personId = need(formData, "person_id");
  const page = `/app/person/${personId}/${table === "growth_measurements" ? "growth" : "profile"}`;
  const { supabase } = await requireFamily();
  if (!["medications", "conditions", "allergies", "growth_measurements"].includes(table)) failed(page);
  const { error } = await supabase.from(table).delete().eq("id", need(formData, "id"));
  if (error) failed(page, "That was not removed. Please try again.");
  done(page, { removed: "1" });
}

// ---------- Doctors ----------

export async function addDoctor(formData: FormData) {
  const specialty = str(formData, "specialty");
  const form = `/app/doctors/new?specialty=${encodeURIComponent(specialty ?? "")}`;
  const { supabase, home } = await requireFamily();
  const name = str(formData, "name") ?? failed(form, "Please write the doctor’s name.");
  const { data, error } = await supabase.from("doctors").insert({
    family_id: home.id, name, specialty, clinic: str(formData, "clinic"), country: str(formData, "country"), phone: str(formData, "phone"),
  }).select("id").single();
  if (error) failed(form);
  done(`/app/doctors/${data!.id}`);
}

export async function deleteDoctor(formData: FormData) {
  const id = need(formData, "id");
  const { supabase } = await requireFamily();
  const { error } = await supabase.from("doctors").delete().eq("id", id);
  if (error) failed(`/app/doctors/${id}`, "That was not removed. Please try again.");
  done("/app/doctors", { removed: "1" });
}

// ---------- Pregnancy ----------

export async function savePregnancy(formData: FormData) {
  const personId = need(formData, "person_id");
  const id = str(formData, "pregnancy_id");
  const page = `/app/person/${personId}/pregnancy`;
  const form = id ? `${page}?id=${id}&edit=1` : `${page}/new`;
  const { supabase, familyId } = await requireEditable(personId, form);
  const due_date = str(formData, "due_date") ?? failed(form, "Please add the due date.");
  const { data, error } = id
    ? await supabase.from("pregnancies").update({ due_date }).eq("id", id).eq("person_id", personId).select("id")
    : await supabase.from("pregnancies").insert({ family_id: familyId, person_id: personId, due_date }).select("id");
  if (error || !data?.length) failed(form);
  if ((await getPeople()).me?.id === personId) await switchOnWomenPart("pregnancy");
  done(`${page}?id=${data![0].id}`);
}

/** Questions for the doctor are kept with the pregnancy, one on each line. */
export async function saveQuestion(formData: FormData) {
  const personId = need(formData, "person_id");
  const id = need(formData, "pregnancy_id");
  const page = `/app/person/${personId}/pregnancy?id=${id}`;
  const { supabase } = await requireFamily();
  const { data: current, error: readError } = await supabase.from("pregnancies").select("notes").eq("id", id).eq("person_id", personId).maybeSingle();
  if (readError || !current) failed(page);
  const lines = String(current!.notes ?? "").split("\n").filter(Boolean);
  const remove = str(formData, "remove");
  const add = str(formData, "question")?.replace(/\s+/g, " ");
  if (!remove && !add) failed(page, "Write your question first.");
  const next = remove ? lines.filter((l) => l !== remove) : [...lines, add!];
  const { error } = await supabase.from("pregnancies").update({ notes: next.join("\n") || null }).eq("id", id).eq("person_id", personId);
  if (error) failed(page);
  done(page, {});
}

export async function setPregnancyStatus(formData: FormData) {
  const personId = need(formData, "person_id");
  const id = need(formData, "pregnancy_id");
  const status = str(formData, "status") === "active" ? "active" : "ended";
  const page = `/app/person/${personId}/pregnancy?id=${id}`;
  const { supabase } = await requireFamily();
  // A pregnancy that ended with a birth is never reopened or closed from here
  const { data, error } = await supabase.from("pregnancies").update({ status }).eq("id", id).eq("person_id", personId).neq("status", "born").select("id");
  if (error || !data?.length) failed(page);
  done(page, {});
}

export async function recordBirth(formData: FormData) {
  const personId = need(formData, "person_id");
  const pregnancyId = need(formData, "pregnancy_id");
  const form = `/app/person/${personId}/pregnancy/birth?id=${pregnancyId}`;
  const { supabase, familyId, user, person: mother } = await requireEditable(personId, form);
  const names = [1, 2, 3].map((n) => str(formData, `baby_name_${n}`)).filter((n) => n !== null);
  if (!names.length) failed(form, "Please write the baby’s name. You can change it later.");
  const birth_date = str(formData, "birth_date") ?? failed(form, "Please add the date of birth.");
  const weights = names.map((_, i) => decimal(formData, `birth_weight_${i + 1}`, 10));
  if (weights.some(Number.isNaN)) failed(form, "Please check the weight. Write it in kilograms, like 3.2.");

  // Closing the pregnancy first means a second tap cannot create the babies twice
  const { data: closed, error: closeError } = await supabase.from("pregnancies").update({ status: "born" })
    .eq("id", pregnancyId).eq("person_id", personId).eq("status", "active").select("id");
  if (closeError || !closed?.length) failed(form, "This pregnancy is already closed.");

  const { data: babies, error } = await supabase.from("people").insert(names.map((full_name) => ({
    family_id: familyId, full_name, relationship: "Child", birth_date, home_country: mother.home_country,
  }))).select("id, full_name");
  if (error || !babies?.length) {
    await supabase.from("pregnancies").update({ status: "active" }).eq("id", pregnancyId);
    return failed(form, planRefusal(error, mother));
  }
  const idOf = names.map((n, i) => babies.filter((b) => b.full_name === n)[names.slice(0, i).filter((x) => x === n).length].id);
  const growth = idOf.flatMap((person_id, i) => (weights[i] ? [{ family_id: familyId, person_id, measured_on: birth_date, weight_kg: weights[i], notes: "At birth" }] : []));
  const results = await Promise.all([
    supabase.from("pregnancies").update({ baby_person_id: idOf[0] }).eq("id", pregnancyId),
    supabase.from("records").insert(idOf.map((person_id) => ({
      family_id: familyId, person_id, type: "visit", title: "Birth", record_date: birth_date, provider: str(formData, "hospital"), specialty: "Paediatrician", created_by: user.id,
    }))),
    growth.length ? supabase.from("growth_measurements").insert(growth) : null,
  ]);
  if ((await getPeople()).me?.id === personId) await switchOnWomenPart("after_birth");
  const ids = `/app/children?welcome=${encodeURIComponent(names.join(", "))}`;
  if (results.some((r) => r?.error)) failed(ids, "The record is ready, but some birth details were not saved. Please add them again.");
  done(ids, {});
}

// ---------- Sharing ----------

export async function createShareLink(formData: FormData) {
  const personId = need(formData, "person_id");
  const asked = str(formData, "kind");
  const kind = asked === "emergency" || asked === "school" ? asked : "summary";
  const page = `/app/person/${personId}/share${kind === "summary" ? "" : `?kind=${kind}`}`;
  let form = kind === "school" ? `/app/person/${personId}/school` : page;
  const { supabase, familyId, user, person } = await requireEditable(personId, form);
  const days = [1, 7, 30].find((d) => String(d) === str(formData, "days")) ?? 1;

  // The emergency card always shows the same things. For the others, only what was switched on goes in.
  let choice = {};
  const papers = kind === "summary" ? formData.getAll("paper").map(String).slice(0, MAX_PICKED) : [];
  if (papers.length) {
    // A page for one specialty. The database works out which private parts these papers belong to.
    const specialty = SPECIALTIES.find((x) => x === str(formData, "specialty")) ?? null, conditions = !formData.has("nocond");
    form = `/app/person/${personId}/specialty?${new URLSearchParams([["ready", "1"], ...(specialty ? [["s", specialty]] : []), ...(conditions ? [] : [["nocond", "1"]]), ...papers.map((p) => ["r", p])])}`;
    choice = { record_ids: papers, specialty, sections: ["allergies", "medicines", ...(conditions ? ["conditions"] : [])] };
  } else if (kind !== "emergency") {
    const show = formData.getAll("show").map(String);
    const sections = LINK_SECTIONS[kind].filter((s) => show.includes(s.key)).flatMap((s) => [...s.sections]);
    const parts = kind === "summary" ? privateParts(formData) : [];
    if (!sections.length && !parts.length) failed(form, "Choose at least one thing to share.");
    choice = { sections, parts };
  }
  const { data, error } = await supabase.from("share_links").insert({
    family_id: familyId, person_id: personId, created_by: user.id, kind, expires_at: new Date(Date.now() + days * 86400000).toISOString(), ...choice,
  }).select("id").single();
  if (error) failed(form, planRefusal(error, person) ?? "The link was not made. Please try again.");
  done(page, { link: data!.id });
}

export async function revokeShareLink(formData: FormData) {
  const from = str(formData, "from");
  const page = from?.startsWith("/app/") ? from : "/app/family";
  const { supabase } = await requireFamily();
  const { data, error } = await supabase.from("share_links").update({ revoked: true }).eq("id", need(formData, "id")).select("id");
  if (error || !data?.length) failed(page, "The link was not stopped. Please try again.");
  done(page, { stopped: "1" });
}

// ---------- Family ----------

/** A partner starts with nothing shared. The other parent and a helper get the children named here, and nobody else. */
export async function createInvite(formData: FormData) {
  const child_ids = formData.getAll("child").map(String);
  const asked = str(formData, "for");
  const as = asked === "helper" || asked === "parent" ? asked : "partner";
  const form = as === "helper" ? `/app/person/${child_ids[0]}/helper` : as === "parent" ? "/app/family/parent" : "/app/family/partner";
  const { supabase, user, home, canInviteFor } = await requireFamily();
  const { people, me } = await getPeople();
  const label = str(formData, "label") ?? failed(form, "Please write their name.");
  if (as !== "partner" && !child_ids.length) failed(form, "Choose at least one person.");
  // An invitation opens one family: the one of the people it is about. A partner is invited to where my own record is.
  const about = as === "partner" ? (me ? [me] : []) : child_ids.map((id) => people.find((p) => p.id === id && p.canEdit) ?? failed(form, "We could not find that person."));
  const familyId = about[0]?.family_id ?? home.id;
  if (about.some((p) => p.family_id !== familyId)) failed(form, "The people you chose are in two families. Please make one invitation for each family.");
  if (about.length ? !about.every(canInviteFor) : !home.canAdd) failed("/app/family", "You can’t invite people to this family.");
  const { data, error } = await supabase.from("invites").insert({
    family_id: familyId, label: label.slice(0, 80), created_by: user.id, role: as === "helper" ? "viewer" : "editor",
    child_ids: as === "partner" ? [] : child_ids, child_level: as === "parent" ? "manager" : "helper",
  }).select("id").single();
  if (error) failed(form, planRefusal(error, about[0]) ?? "The invitation was not made. Please try again.");
  done("/app/family", { invite: data!.id });
}

/** What one member of the family can see of my own record. */
export async function shareMyRecord(formData: FormData) {
  const member = need(formData, "member");
  const page = `/app/family/${member}`;
  const { supabase } = await requireFamily();
  const level = SHARE_LEVELS.find((l) => l.value === str(formData, "level"))?.value ?? failed(page, "Choose what to share first.");
  const { error } = await supabase.rpc("share_my_record", { member, new_level: level, new_parts: privateParts(formData) });
  if (error) failed(page);
  done(page);
}

export async function stopSharingMyRecord(formData: FormData) {
  const member = need(formData, "member");
  const page = `/app/family/${member}`;
  const { supabase } = await requireFamily();
  const { error } = await supabase.rpc("stop_sharing_my_record", { member });
  if (error) failed(page, "Sharing was not stopped. Please try again.");
  done(page, { stopped: "1" });
}

/** Gives someone already in the family the same control over the children I choose. */
export async function addOtherParent(formData: FormData) {
  const member = need(formData, "member");
  const form = `/app/family/parent?member=${member}`;
  const { supabase } = await requireFamily();
  const children = formData.getAll("child").map(String);
  if (!children.length) failed(form, "Choose at least one person.");
  for (const pid of children) {
    const { error } = await supabase.rpc("add_other_parent", { pid, member });
    if (error) failed(form);
  }
  done("/app/family");
}

export async function addHelper(formData: FormData) {
  const pid = need(formData, "person_id");
  const page = `/app/person/${pid}/helper`;
  const { supabase } = await requireFamily();
  const { error } = await supabase.rpc("add_helper", { pid, member: need(formData, "member") });
  if (error) failed(page, planRefusal(error, (await getPeople()).people.find((p) => p.id === pid)));
  done(page);
}

export async function endHelper(formData: FormData) {
  const pid = need(formData, "person_id");
  const page = `/app/person/${pid}/helper`;
  const { supabase } = await requireFamily();
  const { error } = await supabase.rpc("end_helper", { pid, member: need(formData, "member") });
  if (error) failed(page, "Their access was not ended. Please try again.");
  done(page, { ended: "1" });
}

export async function revokeInvite(formData: FormData) {
  const { supabase } = await requireFamily();
  const { data, error } = await supabase.from("invites").update({ revoked: true }).eq("id", need(formData, "id")).select("id");
  if (error || !data?.length) failed("/app/family", "The invitation was not cancelled. Please try again.");
  done("/app/family", { cancelled: "1" });
}

export async function setNextKeeper(formData: FormData) {
  const { supabase } = await requireFamily();
  const { error } = await supabase.rpc("set_next_keeper", { fid: need(formData, "family_id"), member: need(formData, "member") });
  if (error) failed("/app/takeover");
  done("/app/takeover");
}

export async function transferKeeper(formData: FormData) {
  const { supabase } = await requireFamily();
  if (str(formData, "confirm") !== "on") failed("/app/takeover", "Please tick the box first.");
  const { error } = await supabase.rpc("transfer_keeper", { fid: need(formData, "family_id"), member: need(formData, "member") });
  if (error) failed("/app/takeover");
  done("/app/takeover");
}
