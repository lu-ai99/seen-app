import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/**
 * Every admin page and action calls this first; the layout alone does not protect a page.
 * Anyone else sees the ordinary "not found" page, so the address gives nothing away.
 */
export const requireAdmin = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin");
  const { data } = await supabase.rpc("is_admin");
  if (data !== true) notFound();
  return supabase;
});
