"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPeople, isChild, requireFamily } from "@/lib/family";
import { CARE, MOODS, NOTE_KINDS, isCarePart } from "@/lib/care";
import { isDate, isTime } from "@/lib/calendar";
import { planRefusal } from "@/lib/plan";

// Notes, women's health, after birth, food, support plan, reminders and pictures.

const str = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? "").trim().slice(0, max) || null;
const need = (f: FormData, k: string) => str(f, k) ?? "";
const date = (f: FormData, k: string) => { const v = str(f, k); return isDate(v) ? v : null; };

function back(path: string, note: Record<string, string>): never {
  const [route, query] = path.split("?");
  const params = new URLSearchParams(query);
  for (const [k, v] of Object.entries(note)) params.set(k, v);
  redirect(`${route}?${params}`);
}
const failed = (path: string, message = "That was not saved. Please try again.") => back(path, { error: message });
function done(path: string, note: Record<string, string> = { saved: "1" }): never {
  revalidatePath("/app", "layout");
  back(path, note);
}

/** Ids come from the browser. The database checks every one again; this gives a clear answer first. */
async function person(id: string, path: string, who: "edit" | "note" | "see" = "edit") {
  const family = await requireFamily();
  const { people, me } = await getPeople();
  const p = people.find((x) => x.id === id) ?? failed(path, "We could not find that person.");
  if (who !== "see" && !p.canEdit && !(who === "note" && p.access === "helper")) failed(path, "You can read this record, but not change it.");
  return { ...family, person: p, isMe: p.id === me?.id, row: { family_id: p.family_id, person_id: p.id } };
}

// ---------- Notes ----------

export async function addNote(formData: FormData) {
  const id = need(formData, "person_id");
  const kind = str(formData, "kind") === "medicine" ? "medicine" : "event";
  const home = str(formData, "from") === "home";
  const page = home ? "/app" : `/app/person/${id}/notes`;
  const form = home ? page : `${page}?new=${kind}`;
  const { supabase, row, person: p } = await person(id, form, "note");
  const picked = str(formData, "medicine", 200);
  const title = kind === "medicine" ? (picked === "other" ? str(formData, "other", 200) : picked) : str(formData, "what", 200);
  if (!title) failed(form, kind === "medicine" ? "Choose the medicine first, or write its name." : "Write a few words about what happened.");
  const happened_on = date(formData, "happened_on") ?? failed(form, "Please add the day.");
  const time = str(formData, "happened_at");
  const kinds = NOTE_KINDS[isChild(p) ? "child" : "adult"];
  const { error } = await supabase.from("care_notes").insert({
    ...row, kind, title, happened_on, happened_at: isTime(time) ? time : null,
    amount: kind === "medicine" ? str(formData, "amount", 200) : null,
    detail: kind === "event" ? kinds.find((k) => k === str(formData, "what_kind")) ?? null : null,
    after_what: kind === "event" ? str(formData, "after", 200) : null,
    is_private: p.canEdit && formData.has("is_private"),
  });
  if (error) failed(form, planRefusal(error, p));
  done(page, home ? {} : { saved: "1" });
}

export async function removeNote(formData: FormData) {
  const page = `/app/person/${need(formData, "person_id")}/notes`;
  const { supabase } = await person(need(formData, "person_id"), page, "note");
  const { data, error } = await supabase.from("care_notes").delete().eq("id", need(formData, "id")).select("id");
  if (error || !data?.length) failed(page, "That was not removed. Please try again.");
  done(page, { removed: "1" });
}

// ---------- Women's health ----------

export async function setWomenParts(formData: FormData) {
  const page = need(formData, "page");
  const { supabase, user } = await requireFamily();
  const parts = ["periods", "pcos", "sexual_health", "pregnancy", "after_birth"].filter((p) => formData.getAll("part").includes(p));
  const { error } = await supabase.from("profiles").upsert({ user_id: user.id, women_parts: parts });
  if (error) failed(page.startsWith("/app/person/") ? page : "/app/me");
  done(page.startsWith("/app/person/") ? page : "/app/me");
}

export async function addPeriod(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/periods`, form = `${page}?new=1`;
  const { supabase, row } = await person(id, form);
  const started_on = date(formData, "started_on") ?? failed(form, "Please add the first day.");
  const ended_on = date(formData, "ended_on");
  if (ended_on && ended_on < started_on) failed(form, "The last day is before the first day. Please check the dates.");
  const { error } = await supabase.from("periods").insert({ ...row, started_on, ended_on, flow: str(formData, "flow", 20), pain: str(formData, "pain", 20), feeling: str(formData, "feeling") });
  if (error) failed(form);
  done(page);
}

export async function endPeriod(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/periods`;
  const { supabase } = await person(id, page);
  const ended_on = date(formData, "ended_on") ?? failed(page, "Please add the last day.");
  const { data, error } = await supabase.from("periods").update({ ended_on }).eq("id", need(formData, "id")).eq("person_id", id).select("id");
  if (error || !data?.length) failed(page, "That was not saved. Please check the date.");
  done(page);
}

export async function removePeriod(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/periods`;
  const { supabase } = await person(id, page);
  const { error } = await supabase.from("periods").delete().eq("id", need(formData, "id")).eq("person_id", id);
  if (error) failed(page, "That was not removed. Please try again.");
  done(page, { removed: "1" });
}

// ---------- After birth, PCOS, sexual health, food, support plan ----------

export async function addEntry(formData: FormData) {
  const id = need(formData, "person_id"), part = need(formData, "part");
  if (!isCarePart(part)) failed("/app");
  const area = CARE[part as keyof typeof CARE].areas.find((a) => a.name === str(formData, "area")) ?? failed("/app");
  const page = `/app/person/${id}/care/${part}?area=${encodeURIComponent(area.name)}`;
  const { supabase, row, isMe, person: p } = await person(id, page);
  if (CARE[part as keyof typeof CARE].own && !isMe) failed("/app");
  const title = str(formData, "title", 200) ?? failed(page, area.name === "Mood" ? "Choose how you are today." : "Write a few words first.");
  if (area.name === "Mood" && !MOODS.includes(title)) failed(page);
  const { error } = await supabase.from("health_entries").insert({ ...row, part, area: area.name, title, detail: str(formData, "detail"), entry_date: date(formData, "entry_date") });
  if (error) failed(page, planRefusal(error, p));
  if (part === "support") await supabase.from("person_details").upsert({ ...row, needs_support: true });
  done(page);
}

export async function removeEntry(formData: FormData) {
  const id = need(formData, "person_id"), part = need(formData, "part");
  const page = `/app/person/${id}/care/${isCarePart(part) ? part : "support"}?area=${encodeURIComponent(need(formData, "area"))}`;
  const { supabase } = await person(id, page);
  const { error } = await supabase.from("health_entries").delete().eq("id", need(formData, "id")).eq("person_id", id);
  if (error) failed(page, "That was not removed. Please try again.");
  done(page, { removed: "1" });
}

/** A food reaction becomes an allergy only when a parent says so. It then shows on the emergency card. */
export async function foodAllergy(formData: FormData) {
  const id = need(formData, "person_id"), food = need(formData, "food").slice(0, 200);
  const page = `/app/person/${id}/care/food?area=Reactions`;
  const { supabase, row } = await person(id, page);
  if (!food) failed(page);
  const { error } = str(formData, "take_off")
    ? await supabase.from("allergies").delete().eq("person_id", id).eq("id", need(formData, "take_off"))
    : await supabase.from("allergies").insert({ ...row, substance: food, reaction: str(formData, "reaction", 200) });
  if (error) failed(page);
  done(page);
}

// ---------- Details kept off the card ----------

export async function saveInsurance(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/profile`;
  const { supabase, row } = await person(id, page);
  const insurance_number = str(formData, "insurance_number", 100);
  // The database lets the number change, but not whose it is, so this is not one combined write
  const { data, error } = await supabase.from("person_details").update({ insurance_number }).eq("person_id", id).select("person_id");
  if (error || (!data.length && (await supabase.from("person_details").insert({ ...row, insurance_number })).error)) failed(page);
  done(page);
}

// ---------- Reminders ----------

export async function addReminder(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/reminders`, form = `${page}?new=1`;
  const { supabase, row, person: p } = await person(id, form, "see");
  const chosen = str(formData, "medicine");
  const { data: med } = chosen && chosen !== "other"
    ? await supabase.from("medications").select("id, local_name, strength").eq("id", chosen).eq("person_id", id).maybeSingle() : { data: null };
  const title = med ? med.local_name.slice(0, 200) : str(formData, "other", 200) ?? failed(form, "Choose the medicine first, or write its name.");
  const times = [...new Set(formData.getAll("time").map(String).filter(isTime))].sort();
  if (!times.length) failed(form, "Add at least one time.");
  const weekdays = [1, 2, 3, 4, 5, 6, 7].filter((d) => formData.getAll("day").includes(String(d)));
  if (!weekdays.length) failed(form, "Choose at least one day.");
  const starts_on = date(formData, "starts_on") ?? failed(form, "Please add the first day.");
  const ends_on = date(formData, "ends_on");
  if (ends_on && ends_on < starts_on) failed(form, "The last day is before the first day. Please check the dates.");
  const { data, error } = await supabase.from("reminders").insert({ ...row, kind: "medicine", title, medication_id: med?.id ?? null, times, weekdays, starts_on, ends_on }).select("id").single();
  if (error) failed(form, planRefusal(error, p));
  done(page, { saved: data!.id });
}

export async function changeReminder(formData: FormData) {
  const page = `/app/person/${need(formData, "person_id")}/reminders`;
  const { supabase } = await requireFamily();
  const id = need(formData, "id"), to = str(formData, "to");
  const { error } = to === "remove" ? await supabase.from("reminders").delete().eq("id", id) : await supabase.from("reminders").update({ is_on: to === "on" }).eq("id", id);
  if (error) failed(page);
  done(page, { changed: to ?? "off" });
}

// ---------- Pictures and extra pages ----------

/** Called after the file has gone to private storage. */
export async function addPicture(formData: FormData): Promise<{ error?: string }> {
  const { supabase } = await requireFamily();
  const id = need(formData, "person_id"), file_path = need(formData, "file_path");
  const about = (await getPeople()).people.find((p) => p.id === id && p.canEdit);
  if (!about) return { error: "You can read this record, but not change it." };
  const title = str(formData, "title", 200);
  if (!title) return { error: "Say in a few words what it shows." };
  const { error } = await supabase.from("health_pictures").insert({ family_id: about.family_id, person_id: id, file_path, title, taken_on: date(formData, "taken_on") });
  if (error) return { error: planRefusal(error, about) ?? "That was not saved. Please try again." };
  revalidatePath("/app", "layout");
  return {};
}

export async function removePicture(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/pictures`;
  const { supabase } = await person(id, page);
  const { data, error } = await supabase.from("health_pictures").delete().eq("id", need(formData, "id")).eq("person_id", id).select("file_path");
  if (error || !data?.length) failed(page, "That was not removed. Please try again.");
  await supabase.storage.from("records").remove([data![0].file_path]);
  done(page, { removed: "1" });
}

/** Another page of a paper that is already kept. */
export async function addPaperPage(formData: FormData): Promise<{ error?: string }> {
  const { supabase } = await requireFamily();
  const id = need(formData, "record_id");
  const { data: record } = await supabase.from("records").select("person_id").eq("id", id).maybeSingle();
  const about = (await getPeople()).people.find((p) => p.id === record?.person_id && p.canEdit);
  if (!about) return { error: "You can read this record, but not change it." };
  const { data: last } = await supabase.from("record_papers").select("position").eq("record_id", id).order("position", { ascending: false }).limit(1);
  const { error } = await supabase.from("record_papers").insert({ family_id: about.family_id, person_id: about.id, record_id: id, file_path: need(formData, "file_path"), position: Math.min(50, (last?.[0]?.position ?? 1) + 1) });
  if (error) return { error: planRefusal(error, about) ?? "That was not saved. Please try again." };
  revalidatePath("/app", "layout");
  return {};
}
