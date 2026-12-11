import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const CONSENT_VERSION = "2026-12-v1";

export const RECORD_TYPES = [
  { value: "lab", label: "Lab result" },
  { value: "visit", label: "Doctor visit" },
  { value: "prescription", label: "Prescription" },
  { value: "vaccine", label: "Vaccine" },
  { value: "surgery", label: "Surgery" },
  { value: "imaging", label: "Scan / imaging" },
  { value: "other", label: "Other" },
] as const;

export function typeLabel(t: string) {
  return RECORD_TYPES.find((r) => r.value === t)?.label ?? t;
}

export function initials(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
}

/** Signed-in user + their family membership. Redirects to onboarding if needed. */
export async function requireFamily() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: consent } = await supabase.from("consents").select("version")
    .eq("user_id", user.id).eq("version", CONSENT_VERSION).maybeSingle();
  const { data: membership } = await supabase.from("family_memberships")
    .select("family_id, role, families(name)").eq("user_id", user.id).limit(1).maybeSingle();

  if (!consent || !membership) redirect("/onboarding");

  const family = membership.families as unknown as { name: string } | null;
  const { data: profile } = await supabase.from("profiles")
    .select("display_name, account_mode, modules, care_countries").eq("user_id", user.id).maybeSingle();
  return {
    supabase,
    user,
    familyId: membership.family_id as string,
    familyName: family?.name ?? "My family",
    role: membership.role as "keeper" | "editor" | "viewer",
    canEdit: membership.role === "keeper" || membership.role === "editor",
    isKeeper: membership.role === "keeper",
    profile: {
      displayName: (profile?.display_name as string | null) ?? null,
      mode: ((profile?.account_mode as string) ?? "family") as "personal" | "family",
      modules: ((profile?.modules as string[]) ?? []) as string[],
      countries: ((profile?.care_countries as string[]) ?? []) as string[],
    },
  };
}
