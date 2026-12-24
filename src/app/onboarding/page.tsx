import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Steps } from "./Steps";

export const metadata = { title: "Welcome" };

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase.from("family_memberships").select("families(created_by)").eq("user_id", user.id);
  const mine = data?.some((m) => (m.families as unknown as { created_by: string } | null)?.created_by === user.id);
  return <main><Steps joining={!!data?.length && !mine} error={error} /></main>;
}
