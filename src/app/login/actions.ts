"use server";
import { redirect } from "next/navigation";
import { headers, cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export async function sendMagicLink(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  if (!email) redirect("/login?error=Please+enter+your+email");

  // Remember where to go after sign-in (e.g. an invite link); internal paths only
  const next = String(formData.get("next") || "");
  if (next.startsWith("/") && !next.startsWith("//")) {
    (await cookies()).set("seen_next", next, { httpOnly: true, sameSite: "lax", secure: true, maxAge: 3600, path: "/" });
  }

  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect("/login?sent=1");
}
