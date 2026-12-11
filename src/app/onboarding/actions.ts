"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CONSENT_VERSION } from "@/lib/family";

export async function completeOnboarding(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (formData.get("consent") !== "on") redirect("/onboarding?error=Please+agree+to+continue");
  const yourName = String(formData.get("your_name") || "").trim();
  const mode = formData.get("account_mode") === "personal" ? "personal" : "family";
  const modules = formData.getAll("modules").map(String);
  const countries = String(formData.get("countries") || "").split(",").map((c) => c.trim()).filter(Boolean);
  const familyName = String(formData.get("family_name") || "").trim()
    || (mode === "personal" ? `${yourName || "My"} health` : `${yourName ? yourName + "'s" : "My"} family`);

  await supabase.from("consents").upsert({ user_id: user.id, version: CONSENT_VERSION });
  await supabase.from("profiles").upsert({
    user_id: user.id, display_name: yourName || null, account_mode: mode, modules, care_countries: countries,
    updated_at: new Date().toISOString(),
  });

  const { data: existing } = await supabase.from("family_memberships").select("family_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!existing) {
    const { data: familyId, error } = await supabase.rpc("create_family", { family_name: familyName });
    if (error) redirect(`/onboarding?error=${encodeURIComponent(error.message)}`);
    const { data: me } = await supabase.from("people").insert({
      family_id: familyId, full_name: yourName || "Me", relationship: "Me", is_self: true,
      home_country: countries[0] ?? null, sex: formData.get("sex") ? String(formData.get("sex")) : null,
    }).select("id").single();
    // Pregnancy chosen with a due date: start tracking straight away
    const due = String(formData.get("due_date") || "");
    if (modules.includes("pregnancy") && due && me) {
      await supabase.from("pregnancies").insert({ family_id: familyId, person_id: me.id, due_date: due });
    }
  }
  redirect("/app");
}
