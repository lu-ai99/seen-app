"use client";
import { useEffect, useRef } from "react";

/** Today and now on this phone. The server's clock may be in another country. */
export function localNow() {
  const n = new Date(), two = (x: number) => String(x).padStart(2, "0");
  return { day: `${n.getFullYear()}-${two(n.getMonth() + 1)}-${two(n.getDate())}`, time: `${two(n.getHours())}:${two(n.getMinutes())}` };
}

/** A day, and if asked a time, that start at now. */
export function When({ day, time, label = "When?" }: { day: string; time?: string; label?: string }) {
  const d = useRef<HTMLInputElement>(null), t = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const now = localNow();
    if (d.current && !d.current.value) d.current.value = now.day;
    if (t.current && !t.current.value) t.current.value = now.time;
  }, []);
  if (!time) return <label className="field"><span>{label}</span><input ref={d} type="date" name={day} required /></label>;
  return (
    <div className="two">
      <label className="field"><span>{label}</span><input ref={d} type="date" name={day} required /></label>
      <label className="field"><span>What time?</span><input ref={t} type="time" name={time} /></label>
    </div>
  );
}
