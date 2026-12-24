"use client";
import { useState } from "react";
import { Fact } from "@/components/ui";
import { formatDate } from "@/lib/constants";

/** Shown on the page and in print. Nothing here is saved. */
export function TripDetails() {
  const [place, setPlace] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [moving, setMoving] = useState(false);
  const trip = [place.trim(), from && `from ${formatDate(from)}`, moving ? "moving there" : until && `until ${formatDate(until)}`].filter(Boolean).join(", ");
  return (
    <>
      <details className="no-print">
        <summary className="link">Add where and when</summary>
        <div className="stack">
          <label className="field"><span>Going to</span><input value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} placeholder="For example, Greece" /></label>
          <div className={moving ? undefined : "two"}>
            <label className="field"><span>From</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            {!moving && <label className="field"><span>Until</span><input type="date" value={until} min={from || undefined} onChange={(e) => setUntil(e.target.value)} /></label>}
          </div>
          <label className="switch">I am moving there<input type="checkbox" checked={moving} onChange={(e) => setMoving(e.target.checked)} /></label>
          <p className="small muted">This goes on the page you print or save. SEEN does not keep it.</p>
        </div>
      </details>
      {trip && <Fact label="My trip" tone="lime">{trip}</Fact>}
    </>
  );
}
