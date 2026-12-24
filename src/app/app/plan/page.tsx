import { AlarmClock, BriefcaseMedical, Check, Download, Share, Users } from "lucide-react";
import { Back, Fact, Head, Leaf, Point } from "@/components/ui";
import { getPeople, requireFamily } from "@/lib/family";
import { getPlan, planLines, type MyPlan, type Plan } from "@/lib/plan";
import { formatDate } from "@/lib/constants";
import { firstName } from "@/lib/names";

export const metadata = { title: "My plan" };

function planNote(p: MyPlan) {
  const day = formatDate(p.active_until);
  if (p.plan === "free") return "Your own record, for as long as you like";
  if (p.status === "payment_problem") return `The last payment did not go through. Your plan stays open until ${day}`;
  if (p.source === "birth") return `A gift for your new baby, until ${day}`;
  if (p.source === "store") return p.status === "cancelled" ? `Cancelled. It stays open until ${day}` : `Renews on ${day}`;
  if (p.source === "admin") return p.active_until ? `A gift from SEEN, until ${day}` : "A gift from SEEN";
  return "Your family’s plan covers you";
}

const used = (n: number, max: number | null) => (max === null ? String(n) : `${n} of ${max}`);

export default async function PlanPage() {
  const { supabase, user } = await requireFamily();
  const [plan, { people, me }, plans, links] = await Promise.all([
    getPlan(), getPeople(),
    supabase.from("plans").select("*").order("position"),
    supabase.from("share_links").select("person_id").eq("created_by", user.id).eq("kind", "summary").eq("revoked", false).gt("expires_at", new Date().toISOString()),
  ]);
  if (!plan || plans.error || links.error) throw new Error("Could not load your plan");
  const mine = plan.people.find((p) => p.person_id === me?.id);
  const paused = plan.limits_on ? plan.people.filter((p) => !p.covered).map((p) => people.find((x) => x.id === p.person_id)).filter((p) => !!p && !p.from) : [];
  const openLinks = links.data.filter((l) => l.person_id === me?.id).length;

  return (
    <>
      <Back href="/app/me" />
      <Head title={plan.ended ? `Your ${plan.ended.name} plan has ended` : "My plan"} sub={plan.ended ? "Every record is still here." : undefined} />
      <section className="hero midnight">
        <Leaf color="#00C4A7" />
        <span className="over">You are on</span>
        <h2>{plan.limits_on ? plan.name : "Everything, for now"}</h2>
        <p>{plan.limits_on ? planNote(plan) : "SEEN is not for sale yet, so nothing is limited"}</p>
      </section>

      {plan.limits_on && (
        <section className="section">
          <h2>What you have used</h2>
          <div className="tiles">
            {mine && <Fact label="My papers" tone="tint" big wide={false}>{used(mine.papers, mine.max_papers)}</Fact>}
            <Fact label="Doctor’s links open" tone="tint" big wide={false}>{used(openLinks, plan.max_links)}</Fact>
            <Fact label="People" tone="tint" big wide={false}>{used(plan.people_used, plan.max_people)}</Fact>
            <Fact label="Helpers" tone="tint" big={plan.max_helpers !== 0 || plan.helpers_used > 0} wide={false}>{plan.max_helpers === 0 && !plan.helpers_used ? "With Duo and Family" : used(plan.helpers_used, plan.max_helpers)}</Fact>
          </div>
          {plan.people_used > 1 && <p className="small muted">People counts everyone with a record in your family, and a partner you invited. Helpers are not counted.</p>}
        </section>
      )}

      {paused.length > 0 && (
        <section className="section">
          <h2>Paused for now</h2>
          <p>Nothing new can be added for {paused.map((p) => firstName(p!.full_name)).join(", ")}. You can still see, correct, download and delete everything. Allergies, medicines and conditions can always be added.</p>
        </section>
      )}

      <section className="section">
        <h2>Always yours, on every plan</h2>
        <Point icon={BriefcaseMedical} title="Emergency card">For everyone you look after</Point>
        <Point icon={Share} title="A page and link for your doctor" />
        <Point icon={Users} title="Sharing your record with your partner">Paying never opens another adult’s record</Point>
        <Point icon={AlarmClock} title="Reminders for yourself" />
        <Point icon={Download} title="Download or delete everything" />
      </section>

      <section className="section">
        <h2>The plans</h2>
        <p className="small muted">The paid plans are not for sale yet.</p>
        {(plans.data as Plan[]).filter((p) => p.key !== "early").map((p) => (
          <div key={p.key} className={`fact ${p.key === plan.plan && plan.limits_on ? "tint" : "grey"} stack tight`}>
            <h3 className="tile-title">{p.name}{p.key === plan.plan && plan.limits_on ? ", your plan" : ""}</h3>
            <ul className="ticks">{planLines(p).map((l) => <li key={l}><Check size={20} aria-hidden />{l}</li>)}</ul>
          </div>
        ))}
      </section>
    </>
  );
}
