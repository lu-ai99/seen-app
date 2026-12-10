"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CONSENT_VERSION } from "@/lib/family";

export async function completeOnboarding(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (formData.get("consent") !== "on") redirect("/onboarding?error=Please+agree+to+continue");
  const familyName = String(formData.get("family_name") || "").trim() || "My family";
  const yourName = String(formData.get("your_name") || "").trim();

  await supabase.from("consents").upsert({ user_id: user.id, version: CONSENT_VERSION });

  const { data: existing } = await supabase.from("family_memberships").select("family_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!existing) {
    const { data: familyId, error } = await supabase.rpc("create_family", { family_name: familyName });
    if (error) redirect(`/onboarding?error=${encodeURIComponent(error.message)}`);
    if (yourName) {
      await supabase.from("people").insert({ family_id: familyId, full_name: yourName, relationship: "Me (family keeper)" });
    }
  }
  redirect("/app");
}
