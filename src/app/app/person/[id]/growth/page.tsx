import Link from "next/link";
import { X } from "lucide-react";
import { Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPerson, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate, todayIso } from "@/lib/constants";
import { addGrowth, removeItem } from "../../../actions";

export const metadata = { title: "Growth" };

const MEASURES = [
  { key: "weight_kg", label: "Weight", unit: "kg" },
  { key: "height_cm", label: "Height", unit: "cm" },
  { key: "head_cm", label: "Head size", unit: "cm" },
] as const;

function Chart({ points, unit, label }: { points: { day: string; value: number }[]; unit: string; label: string }) {
  const times = points.map((p) => Date.parse(p.day)), values = points.map((p) => p.value);
  const [t0, t1, lo, hi] = [Math.min(...times), Math.max(...times), Math.min(...values), Math.max(...values)];
  const at = points.map((p, i) => [12 + ((times[i] - t0) / (t1 - t0 || 1)) * 296, 128 - ((p.value - lo) / (hi - lo || 1)) * 112]);
  return (
    <div className="fact grey">
      <span>{hi} {unit}</span>
      <svg className="chart" viewBox="0 0 320 140" role="img" aria-label={`${label} from ${lo} to ${hi} ${unit}`}>
        <polyline points={at.map((p) => p.join(",")).join(" ")} fill="none" stroke="#007A6E" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {at.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" fill="#101B35" />)}
      </svg>
      <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>{formatDate(points[0].day)}</span><span>{formatDate(points[points.length - 1].day)}</span></span>
    </div>
  );
}

export default async function Growth({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string; saved?: string; removed?: string; error?: string }> }) {
  const { id } = await params;
  const { m, saved, removed, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, canEdit } = await getPerson(id);
  const { data, error: loadError } = await supabase.from("growth_measurements").select("*").eq("person_id", id).order("measured_on").order("created_at");
  if (loadError) throw new Error("Could not load growth");
  const measure = MEASURES.find((x) => x.key === m) ?? MEASURES[0];
  const rows = data.filter((g) => g[measure.key] !== null);
  const points = rows.map((g) => ({ day: g.measured_on as string, value: Number(g[measure.key]) }));

  return (
    <>
      <Back href={`/app/person/${id}`} />
      <Head title={`${firstName(person.full_name)}’s growth`} sub="What was measured, and when." />
      <Message error={error} saved={saved ? "Saved." : removed && "Removed."} />
      <nav className="chips even" aria-label="Measurement">
        {MEASURES.map((x) => <Link key={x.key} className="chip" href={`?m=${x.key}`} aria-current={x.key === measure.key ? "true" : undefined}>{x.label}</Link>)}
      </nav>
      {new Set(points.map((p) => p.day)).size > 1 && <Chart points={points} unit={measure.unit} label={measure.label} />}
      <section>
        {[...rows].reverse().map((g) => (
          <div key={g.id} className="line">
            <span><strong>{Number(g[measure.key])} {measure.unit}</strong><br /><span className="small muted">{formatDate(g.measured_on)}</span></span>
            {canEdit && (
              <details>
                <summary className="link" aria-label={`Remove ${formatDate(g.measured_on)}`} style={{ minWidth: 48, justifyContent: "center" }}><X aria-hidden /></summary>
                <form action={removeItem}>
                  <input type="hidden" name="table" value="growth_measurements" /><input type="hidden" name="id" value={g.id} /><input type="hidden" name="person_id" value={id} />
                  <button className="link">Remove this day</button>
                </form>
              </details>
            )}
          </div>
        ))}
        {!rows.length && <p className="note">Nothing yet.</p>}
      </section>
      <p className="small muted">SEEN shows the numbers. It does not say if they are normal. Ask your doctor.</p>
      {canEdit && (
        <details open={!data.length}>
          <summary className="add">Add a measurement</summary>
          <form action={addGrowth} className="stack">
            <input type="hidden" name="person_id" value={id} />
            <label className="field"><span>Date</span><input type="date" name="measured_on" required max={todayIso()} defaultValue={todayIso()} /></label>
            {MEASURES.map((x) => <label key={x.key} className="field"><span>{x.label} ({x.unit})</span><input name={x.key} inputMode="decimal" /></label>)}
            <Submit>Save</Submit>
          </form>
        </details>
      )}
    </>
  );
}
