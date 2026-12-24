"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { todayIso } from "@/lib/constants";
import { EXTRAS } from "@/lib/plan";

// The database checks again that the caller is an admin, and writes down every change

/** Goes back to the list as it was, with one line about what happened. */
function back(formData: FormData, page: string, note: Record<string, string>): never {
  const params = new URLSearchParams(String(formData.get("list") ?? ""));
  for (const k of ["done", "error"]) params.delete(k);
  for (const [k, v] of Object.entries(note)) params.set(k, v);
  revalidatePath("/admin", "layout");
  redirect(`${page}?${params}`);
}

export async function givePlan(formData: FormData) {
  const supabase = await requireAdmin();
  const day = String(formData.get("until") ?? "");
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < todayIso())) back(formData, "/admin", { error: "Choose a day in the future, or leave the day empty." });
  const { error } = await supabase.rpc("admin_give_plan", {
    member: String(formData.get("member")), new_plan: String(formData.get("plan")), until: day ? `${day}T23:59:59Z` : null,
  });
  back(formData, "/admin", error ? { error: "The plan was not given. Please try again." } : { done: "given" });
}

export async function endPlan(formData: FormData) {
  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_end_plan", { member: String(formData.get("member")) });
  back(formData, "/admin", error ? { error: "The plan was not ended. Please try again." } : { done: "ended" });
}

export async function setLimits(formData: FormData) {
  const supabase = await requireAdmin();
  const { error } = await supabase.rpc("admin_set_limits", { turned_on: formData.get("on") === "1" });
  back(formData, "/admin", error ? { error: "That was not changed. Please try again." } : { done: "limits" });
}

export async function changePlan(formData: FormData) {
  const supabase = await requireAdmin();
  const which = String(formData.get("which"));
  const number = (k: string) => { const v = String(formData.get(k) ?? "").trim(); return v === "" ? null : Number(v); };
  const limits = { people: number("people"), papers: number("papers"), helpers: number("helpers"), links: number("links") };
  if (Object.values(limits).some((n) => n !== null && (!Number.isInteger(n) || n < 0)) || limits.people === 0) {
    back(formData, "/admin/plans", { error: "Write whole numbers, and at least 1 person. Leave a box empty for no limit." });
  }
  const { error } = await supabase.rpc("admin_change_plan", { which, ...limits, extras: EXTRAS.map((e) => e.key).filter((k) => formData.getAll("extra").includes(k)) });
  back(formData, "/admin/plans", error ? { error: "That was not saved. Please try again." } : { done: which });
}
