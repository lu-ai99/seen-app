import Link from "next/link";
import { ChevronDown, Lock } from "lucide-react";
import { Fact, Head, Message, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { requireAdmin } from "@/lib/admin";
import { formatDate, todayIso } from "@/lib/constants";
import type { Plan } from "@/lib/plan";
import { endPlan, givePlan, setLimits } from "./actions";

type Account = {
  user_id: string; name: string | null; email: string | null; joined: string; plan: string; source: "store" | "admin" | "birth" | null; status: string | null;
  started_at: string | null; active_until: string | null; ended_plan: string | null; people: number; papers: number; helpers: number; total: number;
};
type Overview = { limits_on: boolean; accounts: number; by_plan: Record<string, number> };

const DONE: Record<string, string> = { given: "The plan was given.", ended: "The plan was ended. Nothing was deleted.", limits: "Changed." };
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** How they got the plan, and until when. */
function standing(a: Account, name: (key: string) => string) {
  if (!a.source) return a.ended_plan ? `${name(a.ended_plan)} has ended` : "Never had a paid plan";
  const how = a.source === "store" ? "Bought" : a.source === "birth" ? "Birth gift" : a.plan === "early" ? "Early access" : "Given by you";
  const state = a.status === "payment_problem" ? "payment failed, " : a.status === "cancelled" ? "cancelled, " : "";
  const end = !a.active_until ? "no end date" : a.source === "store" && a.status === "active" ? `renews ${formatDate(a.active_until)}` : `ends ${formatDate(a.active_until)}`;
  return `${how} ${formatDate(a.started_at)}, ${state}${end}`;
}

export default async function AdminPeople({ searchParams }: { searchParams: Promise<{ q?: string; plan?: string; page?: string; done?: string; error?: string }> }) {
  const { q = "", plan = "", page: asked, done, error } = await searchParams;
  const page = Math.max(0, Math.trunc(Number(asked)) || 0);
  const supabase = await requireAdmin();
  const [overview, accounts, plans] = await Promise.all([
    supabase.rpc("admin_overview"), supabase.rpc("admin_accounts", { search: q.trim(), only_plan: plan, page }), supabase.from("plans").select("*").order("position"),
  ]);
  if (overview.error || accounts.error || plans.error) throw new Error("Could not load the admin page");
  const { limits_on, by_plan, accounts: all } = overview.data as Overview;
  const list = accounts.data as Account[], kinds = plans.data as Plan[];
  const name = (key: string) => kinds.find((p) => p.key === key)?.name ?? key;
  const here = (more: Record<string, string>) => new URLSearchParams(Object.entries({ q, plan, page: page ? String(page) : "", ...more }).filter(([, v]) => v)).toString();
  const listField = <input type="hidden" name="list" value={here({})} />;

  return (
    <>
      <Head title="People and plans" sub={many(all, "account", "accounts")} />
      <Message error={error} saved={done && DONE[done]} />
      <div className="tiles">
        {kinds.map((p) => <Fact key={p.key} label={p.name} tone={p.key === "free" ? "grey" : "tint"} big wide={false}>{by_plan[p.key] ?? 0}</Fact>)}
      </div>

      <section className={`fact ${limits_on ? "tint" : "grey"} stack`}>
        <h2>{limits_on ? "Plan limits are on" : "Plan limits are off"}</h2>
        <p>{limits_on ? "The database stops people from adding more than their plan includes." : "Everyone can use everything. Turn limits on when people can buy a plan."}</p>
        <form action={setLimits} className="stack">
          {listField}<input type="hidden" name="on" value={limits_on ? "0" : "1"} />
          {!limits_on && <label className="tick"><input type="checkbox" required /><span>I understand that people on Free will then have 1 person and 15 papers, unless I changed the plan. Nothing is deleted.</span></label>}
          <Submit className="btn outline">{limits_on ? "Turn limits off" : "Turn limits on"}</Submit>
        </form>
      </section>

      <section className="section">
        <h2>Accounts</h2>
        <form className="stack tight" role="search">
          {plan && <input type="hidden" name="plan" value={plan} />}
          <label className="field"><span>Find someone</span><input type="search" name="q" defaultValue={q} placeholder="Name or email" /></label>
          <button className="btn dark">Search</button>
        </form>
        <nav className="chips" aria-label="Show one plan">
          {[{ key: "", name: "All" }, ...kinds].map((p) => <Link key={p.key} className="chip" aria-current={p.key === plan ? "true" : undefined} href={`/admin?${here({ plan: p.key, page: "" })}`}>{p.name}</Link>)}
        </nav>
        {!list.length && <p className="muted">Nobody found.</p>}
        <div>
          {list.map((a) => (
            <details key={a.user_id} className="account">
              <summary>
                <span className="row-text"><strong>{a.name || a.email || "No name yet"}</strong>{a.name && <span>{a.email}</span>}
                  <span>{standing(a, name)}</span>
                  <span>{many(a.people, "person", "people")}, {many(a.papers, "paper", "papers")}, {many(a.helpers, "helper", "helpers")}</span></span>
                <span className={`badge ${a.plan === "free" ? "grey" : "tint"}`}>{name(a.plan)}</span><ChevronDown aria-hidden />
              </summary>
              <form action={givePlan} className="stack">
                {listField}<input type="hidden" name="member" value={a.user_id} />
                <label className="field"><span>Give a plan</span>
                  <select name="plan" defaultValue="early">{kinds.filter((p) => p.key !== "free").map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select></label>
                <label className="field"><span>Until (empty means no end date)</span><input type="date" name="until" min={todayIso()} /></label>
                <Submit>Give this plan</Submit>
              </form>
              {a.source === "store" && <p className="small muted">They pay through the App Store or Google Play, and only they can cancel there. A plan you give works next to it, and the bigger one counts.</p>}
              {(a.source === "admin" || a.source === "birth") && (
                <form action={endPlan}>{listField}<input type="hidden" name="member" value={a.user_id} /><Submit className="btn outline" busy="Ending">End this plan now</Submit></form>
              )}
            </details>
          ))}
        </div>
        {(page > 0 || (list[0]?.total ?? 0) > (page + 1) * 50) && (
          <div className="two">
            {page > 0 ? <Link className="btn outline" href={`/admin?${here({ page: String(page - 1) })}`}>Newer</Link> : <span />}
            {(list[0]?.total ?? 0) > (page + 1) * 50 && <Link className="btn outline" href={`/admin?${here({ page: String(page + 1) })}`}>Older</Link>}
          </div>
        )}
      </section>
      <Point icon={Lock} title="No health records here">This page shows plans and counts only. Every change you make is written down.</Point>
    </>
  );
}
