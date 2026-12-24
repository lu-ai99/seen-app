import Link from "next/link";
import { AlarmClock, BadgeCheck, Baby, BriefcaseMedical, ChartLine, CircleUser, Download, Flower2, HandHeart, Layers, Lock, LogOut, NotebookPen, UserPlus, Users } from "lucide-react";
import { Fact, Head, Message, Tile } from "@/components/ui";
import { ForgetSaved } from "@/components/buttons";
import { getPeople, getSharing, requireFamily } from "@/lib/family";
import { ageLabel } from "@/lib/constants";
import { getPlan } from "@/lib/plan";

export const metadata = { title: "Me" };

export default async function Me({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { supabase, user, canAdd, canInviteFor, displayName } = await requireFamily();
  const { me } = await getPeople();
  const [{ data: allergies }, { data: conditions }, { data: meds }, { data: pregnancy }, { access }, plan] = await Promise.all([
    supabase.from("allergies").select("substance").eq("person_id", me?.id ?? "").order("created_at"),
    supabase.from("conditions").select("name, since").eq("person_id", me?.id ?? "").order("created_at"),
    supabase.from("medications").select("local_name").eq("person_id", me?.id ?? "").eq("is_current", true).order("created_at"),
    supabase.from("pregnancies").select("id").eq("person_id", me?.id ?? "").eq("status", "active").limit(1),
    getSharing(), getPlan(),
  ]);
  const others = access.filter((a) => a.person_id === me?.id).length;
  const expecting = !!me && me.sex !== "male" && !pregnancy?.length;
  const text = (list?: string[]) => (list?.length ? list.join("\n") : "None written down");

  return (
    <>
      <Head title={me?.full_name ?? displayName ?? "Me"} sub={[ageLabel(me?.birth_date), me?.home_country].filter(Boolean).join(", ") || user.email} />
      <Message error={error} />
      {me && (
        <>
          <Tile href={`/app/person/${me.id}/profile`} wide tone="teal" icon={CircleUser} title="My profile" sub="Photo, details, allergies and medicines" />
          <div className="tiles">
            <Tile href={`/app/person/${me.id}/notes`} tone="lime" icon={NotebookPen} title="My notes" sub="Medicines and what happened" />
            <Tile href={`/app/person/${me.id}/reminders`} icon={AlarmClock} title="Reminders" sub="Medicine times" />
            <Tile href={`/app/person/${me.id}/results`} tone="tint" icon={ChartLine} title="Results over time" sub="Numbers from my lab papers" />
            <Tile href={`/app/person/${me.id}/conditions`} icon={Layers} title="Long-term conditions" sub="Each one in one place" />
            {me.sex !== "male" && <Tile href={`/app/person/${me.id}/women`} wide tone="lilac" icon={Flower2} title="Women’s health" sub="Only you can see it" />}
          </div>
          <div className="stack tight">
            <Fact label="Allergies" tone="midnight">{text(allergies?.map((a) => a.substance))}</Fact>
            <Fact label="Conditions">{text(conditions?.map((c) => c.name + (c.since ? `, since ${c.since}` : "")))}</Fact>
            <Fact label="Current medicines" tone="tint">{text(meds?.map((m) => m.local_name))}</Fact>
          </div>
        </>
      )}
      {(canAdd || canInviteFor(me) || expecting) && (
        <section className="section">
          <h2>Add someone when you are ready</h2>
          <div className="tiles">
            {canInviteFor(me) && <Tile href="/app/family/partner" icon={UserPlus} title="My partner" sub="With an invitation" />}
            {canAdd && <Tile href="/app/people/new?kind=child" tone="lime" icon={Baby} title="My child" sub="A separate record" />}
            {expecting && <Tile href={`/app/person/${me.id}/pregnancy/new`} tone="lilac" icon={Baby} title="I am expecting a baby" sub="Start with the due date" />}
            {canAdd && <Tile href="/app/people/new?kind=parent" wide={!expecting} tone="tint" icon={HandHeart} title="A parent I care for" sub="With their agreement" />}
          </div>
        </section>
      )}
      <section className="section">
        <h2>My data</h2>
        <div className="tiles">
          <Tile href="/app/family" wide tone="midnight" icon={others > 0 ? Users : Lock} title="Who can see my record" sub={others > 0 ? `You and ${others} other${others === 1 ? "" : "s"}` : "Only you"} />
          {plan && <Tile href="/app/plan" wide tone="tint" icon={BadgeCheck} title="My plan" sub={plan.limits_on ? plan.name : "Everything is open for now"} />}
          <Tile href="/app/data" icon={Download} title="My data" sub="Download, bring back or delete" wide />
          {me && <Tile href={`/app/person/${me.id}/emergency`} wide tone="red" icon={BriefcaseMedical} title="Emergency card" />}
        </div>
      </section>
      <div className="stack">
        {me && <p className="small muted">Signed in as {user.email}</p>}
        <ForgetSaved action="/auth/signout" method="post"><button className="btn outline"><LogOut aria-hidden />Sign out</button></ForgetSaved>
        <Link className="small muted" href="/example">See an example page</Link>
      </div>
    </>
  );
}
