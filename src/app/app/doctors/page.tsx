import { Bone, Brain, Calendar, FileText, HeartPulse, Smile, Stethoscope, type LucideIcon } from "lucide-react";
import { AddLink, Head, Message, Tile, type Tone } from "@/components/ui";
import { getPeople, requireFamily } from "@/lib/family";
import { SPECIALTY_GROUPS, specialtyGroup, specialtyName } from "@/lib/constants";

export const metadata = { title: "Doctors" };

const LOOK: Record<string, { tone: Tone; icon: LucideIcon }> = {
  "Everyday care": { tone: "teal", icon: Stethoscope },
  "Women and pregnancy": { tone: "lilac", icon: Calendar },
  Mind: { tone: "midnight", icon: Brain },
  "Heart, hormones and organs": { tone: "tint", icon: HeartPulse },
  "Bones and movement": { tone: "lime", icon: Bone },
};

export default async function Doctors({ searchParams }: { searchParams: Promise<{ removed?: string }> }) {
  const { removed } = await searchParams;
  const { supabase, familyId } = await requireFamily();
  const { me } = await getPeople();
  const { data, error } = await supabase.from("doctors").select("id, name, specialty, records(count)").eq("family_id", familyId).order("name");
  if (error) throw new Error("Could not load your doctors");
  const doctors = (data ?? []) as unknown as { id: string; name: string; specialty: string | null; records: { count: number }[] }[];

  return (
    <>
      <Head title="My doctors" sub="Each doctor keeps their own visits, tests and prescriptions." />
      <Message saved={removed && "Removed from your list."} />
      {SPECIALTY_GROUPS.map(({ group }) => {
        const list = doctors.filter((d) => specialtyGroup(d.specialty) === group);
        if (!list.length) return null;
        const look = LOOK[group] ?? { tone: "grey" as Tone, icon: Stethoscope };
        return (
          <section key={group} className="section">
            <h2>{group}</h2>
            <div className="tiles">
              {list.map((d, i) => {
                const n = d.records[0]?.count ?? 0;
                return <Tile key={d.id} href={`/app/doctors/${d.id}`} title={d.name} icon={specialtyName(d.specialty) === "Dentist" ? Smile : look.icon}
                  tone={group === "Everyday care" && i % 2 ? "tint" : look.tone} wide={list.length % 2 === 1 && i === 0}
                  sub={[specialtyName(d.specialty), n === 1 ? "1 record" : `${n} records`].filter(Boolean).join(". ")} />;
              })}
            </div>
          </section>
        );
      })}
      {!doctors.length && <p className="note">No doctors yet. Add the ones you see, and link your papers to them.</p>}
      <AddLink href="/app/doctors/new">Add a doctor</AddLink>
      {me && <Tile href={`/app/person/${me.id}/specialty`} wide tone="midnight" icon={FileText} title="Page for one specialty" sub="Only the papers you pick, for one kind of doctor" />}
    </>
  );
}
