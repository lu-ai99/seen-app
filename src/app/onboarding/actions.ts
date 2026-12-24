"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CONSENT_VERSION } from "@/lib/family";
import { planRefusal } from "@/lib/plan";

export async function completeOnboarding(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const fail = (message: string): never => redirect(`/onboarding?error=${encodeURIComponent(message)}`);
  const text = (k: string) => String(formData.get(k) ?? "").trim() || null;
  if (formData.get("consent") !== "on") fail("Please agree first, so SEEN can keep your records.");
  const yourName = text("your_name") ?? fail("Please write your name.");
  const who = formData.getAll("who").map(String);

  const { error: consentError } = await supabase.from("consents").upsert({ user_id: user.id, version: CONSENT_VERSION });
  const { data: memberships, error: readError } = await supabase.from("family_memberships")
    .select("family_id, families(created_by)").eq("user_id", user.id).order("created_at");
  if (consentError || readError) fail("We could not save that. Please try again.");
  // A family I started myself comes before one I was invited to, so an own record never lands in someone else's family by accident
  const startedBy = (m: { families: unknown }) => (m.families as { created_by: string } | null)?.created_by;
  const membership = memberships?.find((m) => startedBy(m) === user.id) ?? memberships?.[0];

  // The kinds of care a person chose, under the names the database already uses
  const modules = [["expecting", "pregnancy"], ["children", "baby"], ["parent", "parent"]].filter(([k]) => who.includes(k)).map(([, v]) => v);
  const alone = !who.some((w) => w !== "me");
  const { error: profileError } = await supabase.from("profiles").upsert({
    user_id: user.id, display_name: yourName, updated_at: new Date().toISOString(),
    ...(membership ? {} : { account_mode: alone ? "personal" : "family", modules }),
  });
  if (profileError) fail("We could not save that. Please try again.");

  let familyId = membership?.family_id as string | undefined;
  const joining = !!membership && startedBy(membership) !== user.id; // invited into someone else's family

  if (!familyId) {
    const { data, error } = await supabase.rpc("create_family", { family_name: `${yourName}’s family`.slice(0, 120) });
    if (error) fail("We could not start your record. Please try again.");
    familyId = data as string;
  }

  // Safe to run again if an earlier try stopped half way
  const { count } = await supabase.from("people").select("id", { count: "exact", head: true }).eq("owner_user_id", user.id);
  if (!count) {
    const { data: me, error } = await supabase.from("people").insert({
      family_id: familyId, full_name: yourName, relationship: "Me", is_self: true, birth_date: text("birth_date"), home_country: text("country"),
    }).select("id").single();
    if (error || !me) return fail("We could not start your record. Please try again.");

    if (joining) redirect("/app");
    const problems: ({ code?: string; details?: string | null } | null)[] = [];
    const due = text("due_date");
    if (who.includes("expecting") && due) {
      problems.push((await supabase.from("pregnancies").insert({ family_id: familyId, person_id: me.id, due_date: due })).error);
      problems.push((await supabase.from("profiles").update({ women_parts: ["pregnancy"] }).eq("user_id", user.id)).error);
    }
    const others = [
      who.includes("children") && text("child_name") && { full_name: text("child_name"), relationship: "Child", birth_date: text("child_birth_date") },
      who.includes("parent") && text("parent_name") && { full_name: text("parent_name"), relationship: "Parent", birth_date: null },
    ].filter((p) => !!p);
    if (others.length) problems.push((await supabase.from("people").insert(others.map((p) => ({ ...p, family_id: familyId })))).error);
    if (problems.some((p) => planRefusal(p))) redirect("/app?error=" + encodeURIComponent("Your own record is ready. The Free plan is for one person, so nobody else was added."));
    if (problems.some(Boolean)) redirect("/app?error=" + encodeURIComponent("Your record is ready, but something you added was not saved. Please add it again."));
  }
  redirect(who.includes("partner") ? "/app/family/partner" : "/app");
}
