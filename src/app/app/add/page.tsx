import { redirect } from "next/navigation";
import { Back } from "@/components/ui";
import { personHref, pickPerson, requireFamily } from "@/lib/family";
import { AddPapers } from "./AddPapers";

export const metadata = { title: "Add papers" };

export default async function Add({ searchParams }: { searchParams: Promise<{ person?: string; type?: string; pregnancy?: string; part?: string }> }) {
  const { person: asked, type, pregnancy, part } = await searchParams;
  const { supabase, familyId } = await requireFamily();
  const { person, people, me } = await pickPerson(asked, (p) => p.canEdit);
  if (!person) redirect("/app");
  const { data: doctors } = await supabase.from("doctors").select("id, name, specialty").eq("family_id", familyId).order("name");
  return (
    <>
      <Back href={pregnancy ? `/app/person/${person.id}/pregnancy?id=${pregnancy}` : personHref(person, me) === "/app/me" ? "/app" : `/app/person/${person.id}`} />
      <AddPapers familyId={familyId} personId={person.id} type={type} pregnancyId={pregnancy} part={part} doctors={doctors ?? []}
        people={people.map((p) => ({ id: p.id, name: p.id === me?.id ? "Me" : p.full_name }))} />
    </>
  );
}
