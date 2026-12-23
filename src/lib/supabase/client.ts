"use client";
import { createBrowserClient } from "@supabase/ssr";

/** Used only to send papers straight to private storage, past the hosting upload limit. */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
}
