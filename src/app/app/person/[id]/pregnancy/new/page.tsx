import { redirect } from "next/navigation";
import { CircleCheck, FileText, Lock } from "lucide-react";
import { Back, Head, Message, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { savePregnancy } from "../../../../actions";

export const metadata = { title: "Expecting a baby" };

export default async function NewPregnancy({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const { error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  if (!canEdit) redirect("/app");
  const { data } = await supabase.from("pregnancies").select("id").eq("person_id", id).eq("status", "active").limit(1);
  if (data?.length) redirect(`/app/person/${id}/pregnancy?id=${data[0].id}`);
  return (
    <>
      <Back href={isMe ? "/app/me" : `/app/person/${id}`} />
      <Head title={isMe ? "I am expecting a baby" : `${firstName(person.full_name)} is expecting a baby`} sub="Add the date the doctor gave. You can correct it later." />
      <Message error={error} />
      <form action={savePregnancy} className="stack">
        <input type="hidden" name="person_id" value={id} />
        <label className="field"><span>Due date</span><input type="date" name="due_date" required /></label>
        <Point icon={Lock} title={isMe ? "Only you can see it" : "Private"}>{isMe ? "Until you choose to share it" : "Helpers do not see it"}</Point>
        <Point icon={FileText} title="Your earlier history is already here">Nothing to add twice</Point>
        <Point icon={CircleCheck} title="You can close it at any time">No reason needed</Point>
        <Submit busy="Starting">Start</Submit>
      </form>
    </>
  );
}
