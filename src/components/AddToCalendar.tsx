"use client";
import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { googleLink, outlookLink, type CalendarEvent } from "@/lib/calendar";

/** Puts a planned visit in the calendar the person already uses. Other people may see that calendar, so it says nothing about health unless asked. */
export function AddToCalendar({ id, date, time: known, doctor, place }: { id: string; date: string; time?: string | null; doctor?: string | null; place?: string | null }) {
  const [time, setTime] = useState(known ?? "");
  const [named, setNamed] = useState(false);
  const event: CalendarEvent = { uid: id, title: named && doctor ? doctor : "Appointment", date, time: time || null, place: named ? place : null };
  const file = new URLSearchParams({ ...(time ? { time } : {}), ...(named ? { named: "1" } : {}) });
  return (
    <details>
      <summary className="btn"><CalendarPlus aria-hidden />Add to my calendar</summary>
      <div className="stack">
        {!known && <label className="field"><span>What time?</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>}
        {(doctor || place) && <label className="switch">Show who it is with<input type="checkbox" checked={named} onChange={(e) => setNamed(e.target.checked)} /></label>}
        <p className="small muted">{named ? "Anyone who can see your calendar will see this." : "Your calendar will only say “Appointment”, because other people may see it."}</p>
        <a className="btn outline" href={`/app/record/${id}/calendar${file.size ? `?${file}` : ""}`}>Apple or another calendar</a>
        <a className="btn outline" href={googleLink(event)} target="_blank" rel="noreferrer">Google Calendar</a>
        <a className="btn outline" href={outlookLink(event)} target="_blank" rel="noreferrer">Outlook</a>
        <p className="small muted">If you change the visit here later, change it in your calendar too.</p>
      </div>
    </details>
  );
}
