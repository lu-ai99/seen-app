"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvite(formData: FormData) {
  const token = String(formData.get("token") || "");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  // SEEN shows one family for each account, so a second one would hide the first
  const { data: already } = await supabase.from("family_memberships").select("family_id").eq("user_id", user.id).limit(1);
  if (already?.length) redirect(`/invite/${token}?error=${encodeURIComponent("You already have a record on SEEN with this email. For now, an invitation only works with an email that is new to SEEN.")}`);
  const { error } = await supabase.rpc("accept_invite", { invite_token: token });
  if (error) redirect(`/invite/${token}?error=${encodeURIComponent(error.code === "PT402" ? "Their plan has no room for another helper right now. Please tell the person who invited you." : error.message)}`);
  redirect("/onboarding");
}
