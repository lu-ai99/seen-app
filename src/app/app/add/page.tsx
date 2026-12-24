import { redirect } from "next/navigation";
import { Back } from "@/components/ui";
import { personHref, pickPerson, requireFamily } from "@/lib/family";
import { getLimits } from "@/lib/plan";
import { AddPapers } from "./AddPapers";

export const metadata = { title: "Add papers" };

export default async function Add({ searchParams }: { searchParams: Promise<{ person?: string; type?: string; pregnancy?: string; part?: string }> }) {
  const { person: asked, type, pregnancy, part } = await searchParams;
  const { supabase, familyId } = await requireFamily();
  const { person, people, me } = await pickPerson(asked, (p) => p.canEdit);
  if (!person) redirect("/app");
  const [{ data: doctors }, plan] = await Promise.all([
    supabase.from("doctors").select("id, name, specialty").eq("family_id", familyId).order("name"), getLimits(),
  ]);
  // How many more papers each person has room for. Empty means no limit.
  const room = (id: string) => { const p = plan?.people.find((x) => x.person_id === id); return !p ? null : !p.covered ? -1 : p.max_papers === null ? null : Math.max(0, p.max_papers - p.papers); };
  return (
    <>
      <Back href={pregnancy ? `/app/person/${person.id}/pregnancy?id=${pregnancy}` : personHref(person, me) === "/app/me" ? "/app" : `/app/person/${person.id}`} />
      <AddPapers familyId={familyId} personId={person.id} type={type} pregnancyId={pregnancy} part={part} doctors={doctors ?? []}
        people={people.map((p) => ({ id: p.id, name: p.id === me?.id ? "Me" : p.full_name, room: room(p.id) }))} />
    </>
  );
}
