"use client";
import { useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { place, type Dot } from "@/lib/analytics";
import { formatDate } from "@/lib/constants";

const HEIGHT = 132, TOP = 20, BOTTOM = 92;

/** One thing measured over time: the number large, the line under it, and every number in words below. */
export function AnalyticsLine({ name, dots, unit, from, today, start, tone, icon }: { name: string; /** Oldest first. */ dots: Dot[]; unit: string; from: string; today: string; /** The first day, in words. */ start: string; tone: "teal" | "grey"; icon: React.ReactNode }) {
  const last = dots.length - 1;
  const [chosen, choose] = useState(last);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(310);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const now = dots[chosen] ?? dots[last];
  const drawn = dots.flatMap((d, i) => (d.value === null ? [] : [{ i, day: d.day, value: d.value }]));
  const values = drawn.map((d) => d.value), hi = Math.max(...values), lo = Math.min(...values);
  const places = Math.min(3, Math.max(...drawn.map((d) => (String(d.value).split(".")[1] ?? "").length)));
  const labels = hi === lo ? [hi] : [hi, lo];
  const left = Math.max(...labels.map((n) => n.toFixed(places).length)) * 8 + 8;
  const y = (n: number) => (hi === lo ? (TOP + BOTTOM) / 2 : BOTTOM - ((n - lo) / (hi - lo)) * (BOTTOM - TOP));
  const points = drawn.map((d) => ({ ...d, x: left + 8 + place(d.day, from, today) * (width - left - 18), y: y(d.value) }));
  const here = points.find((p) => p.i === chosen);

  const nearest = (e: React.PointerEvent<SVGSVGElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    choose(points.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).i);
  };
  const step = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = by < 0 ? points.findLast((p) => p.i < chosen) : points.find((p) => p.i > chosen);
    if (next) choose(next.i);
  };
  const inWords = `${now.text} ${now.unit}, ${formatDate(now.day)}`;

  return (
    <section className={`card ${tone}`}>
      <div className="card-top"><h2>{name}</h2>{icon}</div>
      <p className="figure">{now.text} <small>{now.unit}</small></p>
      <p className="small strong">{formatDate(now.day)}{now === dots[last] && dots.length > 1 && ", the latest"}{now.about && `, about ${now.about}`}{now.isPrivate && <span className="locked"><Lock size={16} aria-hidden />private</span>}</p>
      {points.length > 1 && (
        <div ref={box}>
          <svg className="line-chart" viewBox={`0 0 ${width} ${HEIGHT}`} height={HEIGHT} tabIndex={0} role="slider" aria-label={`${name} over time`}
            aria-valuemin={0} aria-valuemax={last} aria-valuenow={chosen} aria-valuetext={inWords}
            onPointerDown={nearest} onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) nearest(e); }} onKeyDown={step}>
            {here && <line x1={here.x} x2={here.x} y1="6" y2="104" stroke="currentColor" strokeOpacity=".35" />}
            {labels.map((n) => <g key={n}><line x1={left} x2={width} y1={y(n)} y2={y(n)} stroke="currentColor" strokeOpacity=".22" /><text x="0" y={y(n) + 4}>{n.toFixed(places)}</text></g>)}
            <polyline className="the-line" points={points.map((p) => `${p.x},${p.y}`).join(" ")} />
            {points.map((p) => <circle key={p.i} className={p.i === chosen ? "dot on" : "dot"} cx={p.x} cy={p.y} r={p.i === chosen ? 9 : 6} />)}
            <text x={left} y="126">{start}</text><text x={width} y="126" textAnchor="end">Today</text>
          </svg>
        </div>
      )}
      <details>
        <summary>{dots.length > 1 ? `See all ${dots.length} numbers` : "See the details"}</summary>
        <ul className="numbers">
          {[...dots].reverse().map((d) => (
            <li key={d.id}>
              <b>{d.text} {d.unit}</b>
              <span>{formatDate(d.day)}{d.about && <><br />About {d.about}</>}{d.range && <><br />Range on the paper: {d.range}</>}{d.isPrivate && <><br /><Lock size={14} aria-hidden /> Private</>}</span>
            </li>
          ))}
        </ul>
        {dots.some((d) => d.about) && <p className="small">“About” means SEEN worked it out, to put two units on one line ({unit}). Show your doctor the printed number.</p>}
        {points.length > 0 && points.length < dots.length && <p className="small">Numbers with another unit, or written as words, are only in this list.</p>}
      </details>
    </section>
  );
}
