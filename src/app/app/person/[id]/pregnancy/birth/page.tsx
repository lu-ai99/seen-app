import { redirect } from "next/navigation";
import { Back, Head, Message } from "@/components/ui";
import { getPerson, requireFamily } from "@/lib/family";
import { todayIso } from "@/lib/constants";
import { BirthForm } from "./BirthForm";

export const metadata = { title: "The baby has arrived" };

export default async function Birth({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ id?: string; error?: string }> }) {
  const { id } = await params;
  const { id: pregnancyId, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { canEdit } = await getPerson(id);
  const page = `/app/person/${id}/pregnancy${pregnancyId ? `?id=${pregnancyId}` : ""}`;
  const { data: pg } = await supabase.from("pregnancies").select("id").eq("id", pregnancyId ?? "").eq("person_id", id).eq("status", "active").maybeSingle();
  if (!canEdit || !pg) redirect(page);
  return (
    <>
      <Back href={page} />
      <Head title="The baby has arrived" sub="Each baby gets their own record." />
      <Message error={error} />
      <BirthForm personId={id} pregnancyId={pg.id} today={todayIso()} />
    </>
  );
}
