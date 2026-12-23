"use server";
import { redirect } from "next/navigation";
import { headers, cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

const COOKIE = { httpOnly: true, sameSite: "lax" as const, secure: true, maxAge: 3600, path: "/" };

function friendly(message: string) {
  const m = message.toLowerCase();
  if (m.includes("rate limit")) return "Too many sign-in emails were sent in the last hour. Please wait a little and try again, or use the last email you received.";
  if (m.includes("security purposes")) return "We just sent you an email. Please check your inbox, or wait a minute before asking for another.";
  if (m.includes("expired") || m.includes("invalid")) return "That code didn't work or has expired. Request a new one.";
  return message;
}

export async function sendMagicLink(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email) redirect("/login?error=Please+enter+your+email");
  const jar = await cookies();

  // Remember where to go after sign-in (e.g. an invite link); internal paths only
  const next = String(formData.get("next") || "");
  if (next.startsWith("/") && !next.startsWith("//")) jar.set("seen_next", next, COOKIE);
  jar.set("seen_email", email, COOKIE);

  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) redirect(`/login?error=${encodeURIComponent(friendly(error.message))}`);
  redirect("/login?sent=1");
}

/** Sign in with the 6-digit code from the email: works even if the email opens in another browser. */
export async function verifyCode(formData: FormData) {
  const jar = await cookies();
  const email = String(formData.get("email") || jar.get("seen_email")?.value || "").trim().toLowerCase();
  const token = String(formData.get("code") || "").replace(/\s/g, "");
  if (!email || !/^\d{6,8}$/.test(token)) redirect("/login?sent=1&error=" + encodeURIComponent("Enter the 6-digit code from the email."));

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) redirect("/login?sent=1&error=" + encodeURIComponent(friendly(error.message)));

  const next = jar.get("seen_next")?.value;
  jar.delete("seen_next");
  jar.delete("seen_email");
  redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/app");
}
