import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Back, Head } from "@/components/ui";
import { ExtraClosed } from "@/components/ExtraClosed";
import { MarkSeen } from "@/components/MarkSeen";
import { getPeople, getSharing, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate, todayIso } from "@/lib/constants";
import { activityHref, activityWords, groupActivity, type ActivityRow } from "@/lib/activity";
import { familyExtraClosed } from "@/lib/plan";

export const metadata = { title: "Family activity" };

export default async function Activity() {
  const { supabase, user } = await requireFamily();
  const head = <><Back href="/app" /><Head title="Family activity" sub="What others added or changed in the records you look after together." /></>;
  if (await familyExtraClosed("family_activity")) {
    return <>{head}<ExtraClosed why="extra" extra="family_activity" comes="Family activity comes" name="">Everything others add is still in each record.</ExtraClosed></>;
  }
  const [{ others: people }, { nameOf }, profile, rows] = await Promise.all([
    getPeople(), getSharing(),
    supabase.from("profiles").select("activity_seen_at").eq("user_id", user.id).maybeSingle(),
    // What I did myself is no news
    supabase.from("activity").select("id, person_id, actor_id, what, item_id, at").or(`actor_id.is.null,actor_id.neq.${user.id}`).order("id", { ascending: false }).limit(100),
  ]);
  if (profile.error || rows.error) throw new Error("Could not load the activity");
  const seen = profile.data?.activity_seen_at ? Date.parse(profile.data.activity_seen_at) : 0;
  const lines = groupActivity(rows.data as ActivityRow[]);
  const days = [...new Set(lines.map((l) => l.at.slice(0, 10)))];
  return (
    <>
      {head}
      {rows.data[0] && <MarkSeen until={rows.data[0].at} />}
      {days.map((d) => (
        <section key={d}><h2>{d === todayIso() ? "Today" : formatDate(d)}</h2>
          {lines.filter((l) => l.at.startsWith(d)).map((l) => (
            <Link key={l.key} href={activityHref(l)} className="record-row">
              <span className="row-text">
                <strong>{l.actor_id ? nameOf(l.actor_id) : "Someone who has left"} {activityWords(l, nameOf)}</strong>
                <span>{firstName(people.find((p) => p.id === l.person_id)?.full_name ?? "")}{Date.parse(l.at) > seen && ", new"}</span>
              </span>
              <ChevronRight className="arrow" aria-hidden />
            </Link>
          ))}
        </section>
      ))}
      {!days.length && <p className="note">Nothing yet. When the other parent or a helper adds something, it shows here.</p>}
      <p className="small muted">Only for children and people you care for. What an adult does in their own record is never shown to anyone. Lines are kept for 90 days.</p>
    </>
  );
}
