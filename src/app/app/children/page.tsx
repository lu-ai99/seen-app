import { Baby, Backpack, HandHeart, Ruler, ShieldCheck, Users } from "lucide-react";
import { AddLink, Back, Head, Message, Tile, type Tone } from "@/components/ui";
import { getPeople, requireFamily } from "@/lib/family";
import { ageInYears, formatDate, nameWithAge } from "@/lib/constants";

export const metadata = { title: "My children" };
const TONES: Tone[] = ["teal", "tint", "lime", "lilac"];

export default async function Children({ searchParams }: { searchParams: Promise<{ welcome?: string; error?: string }> }) {
  const { welcome, error } = await searchParams;
  const { canAdd, canInviteFor } = await requireFamily();
  const { children } = await getPeople();
  const youngest = [...children].sort((a, b) => ((a.birth_date ?? "") > (b.birth_date ?? "") ? -1 : 1));
  return (
    <>
      <Back href="/app" />
      <Head title={welcome ? `Welcome, ${welcome}` : "My children"} sub={welcome ? "The pregnancy is closed and kept in its own history." : "Each child has a separate record."} />
      <Message error={error} />
      <div className="tiles">
        {youngest.map((c, i) => {
          const age = ageInYears(c.birth_date);
          return <Tile key={c.id} href={`/app/person/${c.id}`} title={nameWithAge(c.full_name, c.birth_date)} sub={c.from ? c.from : age === null ? "Growth, vaccinations and school page" : age < 2 ? `Born ${formatDate(c.birth_date)}` : "Growth, vaccinations and school page"}
            icon={age === null || age < 2 ? Baby : age < 5 ? Ruler : Backpack} tone={TONES[i % TONES.length]} wide={youngest.length % 2 === 1 && i === 0} />;
        })}
      </div>
      {!children.length && <p className="note">No children added yet.</p>}
      {canAdd && <AddLink href="/app/people/new?kind=child">{children.length ? "Add another child" : "Add my child"}</AddLink>}
      <div className="tiles">
        {children.some((c) => c.canEdit && canInviteFor(c)) && <Tile href="/app/family/parent" wide tone="midnight" icon={Users} title="The other parent" sub="Can see and edit the children you pick" />}
        <Tile href="/app/family" icon={HandHeart} title="Who can see this" sub="My partner, family and helpers" />
        <Tile href="/app/takeover" icon={ShieldCheck} title="Who can take over" sub="If I can’t do it myself" />
      </div>
    </>
  );
}
