"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvite(formData: FormData) {
  const token = String(formData.get("token") || "");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  const { error } = await supabase.rpc("accept_invite", { invite_token: token });
  if (error) redirect(`/invite/${token}?error=${encodeURIComponent(error.code === "PT402" ? "Their plan has no room for another helper right now. Please tell the person who invited you." : error.message)}`);
  // Someone who already has a record keeps it, in their own family, and only sees one more family
  const { count } = await supabase.from("people").select("id", { count: "exact", head: true }).eq("owner_user_id", user.id);
  if (!count) redirect("/onboarding");
  revalidatePath("/app", "layout");
  redirect("/app?joined=1");
}
