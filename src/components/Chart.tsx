import { formatDate } from "@/lib/constants";

/** One measurement over time. The list under it always has every number, so the line is never the only way to read it. */
export function Chart({ points, unit, label }: { points: { day: string; value: number }[]; unit: string; label: string }) {
  const times = points.map((p) => Date.parse(p.day)), values = points.map((p) => p.value);
  const [t0, t1, lo, hi] = [Math.min(...times), Math.max(...times), Math.min(...values), Math.max(...values)];
  // Numbers that never changed sit in the middle, not at the bottom
  const at = points.map((p, i) => [12 + ((times[i] - t0) / (t1 - t0 || 1)) * 296, hi === lo ? 72 : 128 - ((p.value - lo) / (hi - lo)) * 112]);
  return (
    <div className="fact grey">
      <span>{hi} {unit}</span>
      <svg className="chart" viewBox="0 0 320 140" role="img" aria-label={`${label} from ${lo} to ${hi} ${unit}`}>
        <polyline points={at.map((p) => p.join(",")).join(" ")} fill="none" stroke="#007A6E" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {at.map(([x, y], i) => (
          <g key={i}>
            <title>{`${values[i]} ${unit}, ${formatDate(points[i].day)}`}</title>
            <circle cx={x} cy={y} r="14" fill="transparent" /><circle cx={x} cy={y} r="5" fill="#101B35" />
          </g>
        ))}
      </svg>
      {lo !== hi && <span>{lo} {unit}</span>}
      <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span>{formatDate(points[0].day)}</span><span>{formatDate(points[points.length - 1].day)}</span></span>
    </div>
  );
}
