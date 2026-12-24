import { Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { requireAdmin } from "@/lib/admin";
import { EXTRAS, planLines, type Plan } from "@/lib/plan";
import { changePlan } from "../actions";

const LIMITS = [["people", "People", "max_people"], ["papers", "Papers for each person", "max_papers"], ["links", "Doctor’s links at a time", "max_links"], ["helpers", "Helpers", "max_helpers"]] as const;

export default async function AdminPlans({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const { done, error } = await searchParams;
  const supabase = await requireAdmin();
  const { data, error: loadError } = await supabase.from("plans").select("*").order("position");
  if (loadError) throw new Error("Could not load the plans");
  const plans = data as Plan[];
  const saved = plans.find((p) => p.key === done);
  return (
    <>
      <Head title="What each plan includes" sub="A change works at once, for everyone on that plan." />
      <Message error={error} saved={saved && `${saved.name} was saved.`} />
      <p className="note">Prices are changed in the App Store and Google Play, not here.</p>
      {plans.map((p) => (
        <details key={p.key} className="fact grey plan" open={p.key === done}>
          <summary><h2>{p.name}</h2><p className="small muted">{planLines(p).join(", ")}</p></summary>
          <form action={changePlan} className="stack">
            <input type="hidden" name="which" value={p.key} />
            <p className="small muted">Leave a box empty for no limit.</p>
            <div className="two">
              {LIMITS.map(([key, label, column]) => (
                <label key={key} className="field"><span>{label}</span><input type="number" name={key} min={key === "people" ? 1 : 0} step={1} inputMode="numeric" defaultValue={p[column] ?? ""} placeholder="No limit" /></label>
              ))}
            </div>
            {[{ title: "Extras", about: "Off closes it for everyone on this plan. What they already wrote stays readable, and reminders already set keep working.", list: EXTRAS.filter((e) => e.built) },
              { title: "Not built yet", about: "Nobody can use these today. Your choice here counts once each one is built.", list: EXTRAS.filter((e) => !e.built) }].map(({ title, about, list }) => (
              <fieldset key={title}><legend>{title}</legend>
                <p className="small muted">{about}</p>
                {list.map((e) => <label key={e.key} className="switch">{e.label}<input type="checkbox" name="extra" value={e.key} defaultChecked={p.features.includes(e.key)} /></label>)}
              </fieldset>
            ))}
            <Submit>Save {p.name}</Submit>
          </form>
        </details>
      ))}
    </>
  );
}
