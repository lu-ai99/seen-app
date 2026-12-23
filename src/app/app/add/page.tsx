import { redirect } from "next/navigation";
import { Back } from "@/components/ui";
import { getPeople, personHref, pickPerson, requireFamily } from "@/lib/family";
import { AddPapers } from "./AddPapers";

export const metadata = { title: "Add papers" };

export default async function Add({ searchParams }: { searchParams: Promise<{ person?: string; type?: string; pregnancy?: string }> }) {
  const { person: asked, type, pregnancy } = await searchParams;
  const { supabase, familyId, canEdit } = await requireFamily();
  if (!canEdit) redirect("/app");
  const { person } = await pickPerson(asked);
  if (!person) redirect("/app/people/new");
  const { people, me } = await getPeople();
  const { data: doctors } = await supabase.from("doctors").select("id, name, specialty").eq("family_id", familyId).order("name");
  return (
    <>
      <Back href={pregnancy ? `/app/person/${person.id}/pregnancy?id=${pregnancy}` : personHref(person, me) === "/app/me" ? "/app" : `/app/person/${person.id}`} />
      <AddPapers familyId={familyId} personId={person.id} type={type} pregnancyId={pregnancy} doctors={doctors ?? []}
        people={people.map((p) => ({ id: p.id, name: p.id === me?.id ? "Me" : p.full_name }))} />
    </>
  );
}
