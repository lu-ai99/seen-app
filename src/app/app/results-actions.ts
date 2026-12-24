"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPeople, requireFamily } from "@/lib/family";
import { PAPER_PARTS } from "@/lib/constants";
import { isDate } from "@/lib/calendar";
import { planRefusal } from "@/lib/plan";
import { readNumber } from "@/lib/results";

// Results over time, long-term conditions and family activity.

const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max) || null;
const need = (f: FormData, k: string) => str(f, k) ?? "";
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
async function editable(id: string, path: string) {
  const family = await requireFamily();
  const person = (await getPeople()).people.find((p) => p.id === id && p.canEdit) ?? failed(path, "You can read this record, but not change it.");
  return { ...family, person, row: { family_id: person.family_id, person_id: id } };
}

export async function addResult(formData: FormData) {
  const id = need(formData, "person_id"), record_id = str(formData, "record_id");
  const page = `/app/person/${id}/results`;
  const typed = Object.fromEntries(["name", "printed", "unit", "printed_range", "measured_on"].map((k) => [k, need(formData, k)]));
  // What was typed comes back with the message, so nobody copies a paper twice
  const form = `${page}?${new URLSearchParams({ add: "1", ...(record_id ? { record: record_id } : {}), ...typed })}`;
  const { supabase, row, person } = await editable(id, form);
  const name = str(formData, "name", 100) ?? failed(form, "Write the name of the test first.");
  const printed = str(formData, "printed", 40) ?? failed(form, "Write the number from the paper.");
  const value = readNumber(printed);
  if (value === "unclear") failed(form, `${printed} can be read in two ways. Write it without the comma, like ${printed.replaceAll(",", "")}, or with a dot, like ${printed.replace(",", ".")}.`);
  const measured_on = str(formData, "measured_on");
  if (!isDate(measured_on)) failed(form, "Please add the date on the paper.");
  const { error } = await supabase.from("lab_values").insert({
    ...row, record_id, name, printed, value, unit: str(formData, "unit", 40), printed_range: str(formData, "printed_range", 80), measured_on,
    part: PAPER_PARTS.find((p) => p.value === str(formData, "part"))?.value ?? null,
  });
  if (error) failed(form, planRefusal(error, person));
  done(formData.has("another") && record_id ? `${page}?add=1&record=${record_id}` : `${page}?test=${encodeURIComponent(name)}`);
}

export async function removeResult(formData: FormData) {
  const id = need(formData, "person_id");
  const page = `/app/person/${id}/results`;
  const { supabase } = await editable(id, page);
  const { data, error } = await supabase.from("lab_values").delete().eq("id", need(formData, "id")).eq("person_id", id).select("id");
  if (error || !data?.length) failed(page, "That was not removed. Please try again.");
  done(str(formData, "last") ? page : `${page}?test=${encodeURIComponent(need(formData, "test"))}`, { removed: "1" });
}

/** Keeps the ticked things with a condition. The things themselves stay where they are. */
export async function saveConditionItems(formData: FormData) {
  const id = need(formData, "person_id"), condition_id = need(formData, "condition_id");
  const page = `/app/person/${id}/conditions/${condition_id}`, form = `${page}?edit=1`;
  const { supabase, row, person } = await editable(id, form);
  const { data: before, error: readError } = await supabase.from("condition_items").select("id, record_id, medication_id, test_name").eq("condition_id", condition_id);
  if (readError) failed(form);
  const key = (i: { record_id?: string | null; medication_id?: string | null; test_name?: string | null }) => i.record_id ?? i.medication_id ?? `test ${i.test_name?.toLowerCase()}`;
  const want = [
    ...formData.getAll("record").map((v) => ({ record_id: String(v), medication_id: null, test_name: null })),
    ...formData.getAll("medicine").map((v) => ({ record_id: null, medication_id: String(v), test_name: null })),
    ...formData.getAll("test").map((v) => ({ record_id: null, medication_id: null, test_name: String(v).slice(0, 100) })),
  ];
  const wanted = new Set(want.map(key)), had = new Set(before!.map(key));
  const add = want.filter((w) => !had.has(key(w))).map((w) => ({ ...row, condition_id, ...w }));
  // Adding first: if the plan refuses it, nothing has been taken off yet
  if (add.length) { const { error } = await supabase.from("condition_items").insert(add); if (error) failed(form, planRefusal(error, person)); }
  const gone = before!.filter((b) => !wanted.has(key(b))).map((b) => b.id);
  if (gone.length) { const { error } = await supabase.from("condition_items").delete().in("id", gone); if (error) failed(form); }
  done(page);
}

/** From now on, only what happens later counts as new. */
export async function markActivitySeen(until: string) {
  const { supabase, user } = await requireFamily();
  if (!Number.isNaN(Date.parse(until))) await supabase.from("profiles").upsert({ user_id: user.id, activity_seen_at: until });
}
