import Link from "next/link";
import { Activity, Baby, Backpack, BriefcaseMedical, CalendarDays, CircleUser, HandHeart, Plane, Share, ShieldCheck, Users } from "lucide-react";
import { AddLink, Leaf, Logo, Message, Tile, TYPE_LOOK, type Tone } from "@/components/ui";
import { getPeople, getSharing, isChild, isParent, requireFamily, saysMe, shortName, womenParts, type Person } from "@/lib/family";
import { firstName } from "@/lib/names";
import { isOpenFor, openFor } from "@/lib/plan";
import { Today } from "@/components/Today";
import { clock, daysFrom, RECORD_TYPES, ageInYears, formatDate, isPlanned, nameWithAge, pregnancyProgress, specialtyName, todayIso } from "@/lib/constants";

const TONES: Tone[] = ["tint", "lime", "lilac", "teal"];

function personTile(p: Person, i: number, wide: boolean) {
  const child = isChild(p);
  if (!p.canEdit && !child) {
    return <Tile key={p.id} href={`/app/person/${p.id}`} title={`${firstName(p.full_name)}’s ${p.access === "card" ? "emergency card" : p.access === "page" ? "page" : "record"}`} sub={`Shared by ${firstName(p.full_name)}`} icon={CircleUser} tone={TONES[i % TONES.length]} wide={wide} />;
  }
  const age = ageInYears(p.birth_date);
  const sub = child ? "Growth, vaccinations and school page" : isParent(p) ? "Their own record, kept by your family" : (!saysMe(p) && p.relationship) || "Their own record";
  const icon = child ? (age !== null && age >= 5 ? Backpack : Baby) : isParent(p) ? HandHeart : CircleUser;
  return <Tile key={p.id} href={`/app/person/${p.id}`} title={nameWithAge(p.full_name, p.birth_date)} sub={p.from ?? sub} icon={icon} tone={TONES[i % TONES.length]} wide={wide} />;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ joined?: string; error?: string }> }) {
  const { joined, error } = await searchParams;
  const { supabase, user, home, canAdd, displayName } = await requireFamily();
  const { me, others, children } = await getPeople();
  const today = todayIso();
  const yesterday = daysFrom(today, -1), soon = daysFrom(today, 2);
  const looksAfter = [me, ...others].filter((p) => p?.canEdit).map((p) => p!.id);
  const [pregnancies, records, women, reminders, taken, visits, profile, sharing, visitsOpen, activityOpen] = await Promise.all([
    supabase.from("pregnancies").select("id, person_id, due_date").eq("status", "active").order("created_at", { ascending: false }),
    me ? supabase.from("records").select("id, type, title, record_date, specialty").eq("person_id", me.id) : Promise.resolve({ data: [], error: null }),
    womenParts(),
    supabase.from("reminders").select("*, medications(is_current)").eq("kind", "medicine").eq("is_on", true).lte("starts_on", soon),
    supabase.from("care_notes").select("person_id, title, happened_on, happened_at").eq("kind", "medicine").gte("happened_on", yesterday).order("created_at"),
    supabase.from("records").select("id, person_id, title, record_date, visit_time").eq("type", "visit").in("person_id", looksAfter).gte("record_date", yesterday).lte("record_date", soon).order("record_date"),
    supabase.from("profiles").select("activity_seen_at").eq("user_id", user.id).maybeSingle(), getSharing(), openFor("all_visits"), openFor("family_activity"),
  ]);
  if (reminders.error || taken.error || visits.error) throw new Error("Could not load today");
  // Family activity is about records I look after together with someone
  const together = others.some((p) => p.canEdit && isOpenFor(activityOpen, p.id) && sharing.access.some((a) => a.person_id === p.id && a.user_id !== user.id));
  const news = together ? (await supabase.from("activity").select("id", { count: "exact", head: true }).or(`actor_id.is.null,actor_id.neq.${user.id}`).gt("at", profile.data?.activity_seen_at ?? "2000-01-01")).count ?? 0 : 0;
  const allVisits = others.some((p) => p.seesHistory && isOpenFor(visitsOpen, p.id));
  const names = Object.fromEntries(others.map((p) => [p.id, shortName(p)]));
  if (pregnancies.error || records.error) throw new Error("Could not load your home");
  const mine = records.data ?? [];
  const next = mine.filter((r) => isPlanned(r, today)).sort((a, b) => (a.record_date! < b.record_date! ? -1 : 1))[0];
  const count = (type: string) => mine.filter((r) => r.type === type && !isPlanned(r, today)).length;
  const myPregnancy = (pregnancies.data ?? []).find((p) => p.person_id === me?.id && women.includes("pregnancy"));
  const progress = myPregnancy && pregnancyProgress(myPregnancy.due_date);
  const name = firstName(displayName ?? me?.full_name ?? "");

  return (
    <>
      <header className="hello"><h1>{name ? `Hi ${name}` : home.name}</h1><Logo /></header>
      <Message error={error} saved={joined && "You joined. What they share with you shows here, under My family."} />

      {me && (
        <section className="hero midnight">
          {progress ? (
            <>
              <Leaf color="#C6A4E8" />
              <span className="over">{progress.trimesterName} trimester</span>
              <h2>{progress.weeksText}</h2>
              <p>{next ? `Next visit: ${formatDate(next.record_date, true)}, ${specialtyName(next.specialty)?.toLowerCase() ?? next.title}` : `Due ${formatDate(myPregnancy.due_date)}`}</p>
              <Link className="btn" href={`/app/person/${me.id}/pregnancy?id=${myPregnancy.id}`}>Open my pregnancy</Link>
            </>
          ) : next ? (
            <>
              <Leaf color="#00C4A7" />
              <span className="over">Your next visit</span>
              <h2 className={(next.title).length > 11 ? "long" : undefined}>{next.title}</h2>
              <p>{formatDate(next.record_date, true)}</p>
              <Link className="btn" href={`/app/visit?person=${me.id}&id=${next.id}`}>Prepare this visit</Link>
            </>
          ) : !mine.length ? (
            <>
              <Leaf color="#00C4A7" />
              <span className="over">Your own record</span>
              <h2>Add your first paper</h2>
              <p>A blood test, a prescription, anything you have</p>
              <Link className="btn" href={`/app/add?person=${me.id}`}>Add papers</Link>
            </>
          ) : (
            <>
              <Leaf color="#00C4A7" />
              <span className="over">Ready for any doctor</span>
              <h2>My page</h2>
              <p>Allergies, medicines and results on one clear page</p>
              <Link className="btn" href={`/app/visit?person=${me.id}`}>Prepare a visit</Link>
            </>
          )}
        </section>
      )}

      <Today reminders={reminders.data.filter((r) => !r.medication_id || (r.medications as { is_current: boolean } | null)?.is_current)} taken={taken.data} names={names}
        canWrite={[me, ...others].filter((p) => p && (p.canEdit || p.access === "helper")).map((p) => p!.id)}
        visits={visits.data.map((v) => ({ id: v.id, title: v.title, day: v.record_date!, time: clock(v.visit_time), whose: names[v.person_id] ?? "" }))} />

      {(others.length > 0 || !me) && (
        <section className="section">
          <h2>{me ? "My family" : "Shared with you"}</h2>
          <div className="tiles">
            {(pregnancies.data ?? []).filter((p) => p.person_id !== me?.id).map((p) => {
              const person = others.find((o) => o.id === p.person_id);
              return person && (
                <Tile key={p.id} href={`/app/person/${person.id}/pregnancy?id=${p.id}`} wide tone="lilac" icon={Baby}
                  title={`${firstName(person.full_name)}’s pregnancy`} sub={`${pregnancyProgress(p.due_date).weeksText}, due ${formatDate(p.due_date)}`} />
              );
            })}
            {others.map((p, i) => personTile(p, i, others.length % 2 === 1 && i === 0))}
          </div>
          {(allVisits || together) && (
            <div className="tiles">
              {allVisits && <Tile href="/app/visits" icon={CalendarDays} title="Everyone’s visits" sub="In one list" wide={!together} />}
              {together && <Tile href="/app/activity" icon={Activity} title="Family activity" sub={news ? `${news} new` : "Nothing new"} tone={news ? "lime" : "grey"} wide={!allVisits} />}
            </div>
          )}
          {canAdd && (children.length > 0
            ? <AddLink href="/app/people/new?kind=child">Add another child</AddLink>
            : <AddLink href="/app/people/new">Add someone</AddLink>)}
        </section>
      )}

      {me && (
        <section className="section">
          <h2>My records</h2>
          <div className="tiles">
            {RECORD_TYPES.filter((t) => t.value !== "other" || count("other") > 0).map((t) => {
              const { icon: Icon, tone } = TYPE_LOOK[t.value];
              return (
                <Link key={t.value} href={`/app/history?type=${t.value}`} className={`tile count ${tone}${t.value === "other" ? " wide" : ""}`}>
                  <span className="tile-top"><Icon size={28} aria-hidden /><b>{count(t.value)}</b></span>
                  <span className="tile-title">{t.plural}</span>
                </Link>
              );
            })}
          </div>
          <AddLink href={`/app/add?person=${me.id}`}>Add a record</AddLink>
        </section>
      )}

      <div className="tiles">
        {me && <Tile href={`/app/person/${me.id}/share`} wide tone="midnight" icon={Share} title="Share with a doctor" sub="One link, for as long as you choose" />}
        {me && <Tile href={`/app/person/${me.id}/profile`} icon={CircleUser} title="My profile" sub="Photo, details and allergies" />}
        {me && <Tile href={`/app/person/${me.id}/travel`} icon={Plane} title="I’m travelling" sub="Take my health record with me" />}
        <Tile href="/app/family" icon={Users} title="Who can see this" sub="My partner and family" />
        <Tile href="/app/takeover" icon={ShieldCheck} title="Who can take over" sub="If I can’t do it myself" />
        {me && <Tile href={`/app/person/${me.id}/emergency`} wide tone="red" icon={BriefcaseMedical} title="Emergency card" sub="Allergies and medicines first" />}
      </div>
    </>
  );
}
