"use client";
import { useState } from "react";
import { Fact, Head } from "@/components/ui";
import { PrintButton } from "@/components/buttons";

type Part = { label: string; text: string };

/** Pick what the school needs, then print it. What is typed here is only on the page, never saved. */
export function SchoolPage({ name, title, madeBy, parts }: { name: string; title: string; madeBy: string; parts: Part[] }) {
  const [off, setOff] = useState<string[]>([]);
  const [support, setSupport] = useState("");
  const [hardDay, setHardDay] = useState("");
  const [ready, setReady] = useState(false);
  const shown = [
    ...parts.filter((p) => !off.includes(p.label)),
    { label: "Support plan", text: support.trim() }, { label: "What helps on a hard day", text: hardDay.trim() },
  ].filter((p) => p.text);
  const go = (to: boolean) => { setReady(to); window.scrollTo(0, 0); };

  if (ready) {
    return (
      <>
        <Head title={title} sub={madeBy} />
        <div className="stack tight">
          {shown.map((p, i) => <Fact key={p.label} label={p.label} tone={p.label === "Allergies" ? "midnight" : i % 2 ? "tint" : "grey"}>{p.text}</Fact>)}
        </div>
        <p className="small muted">This page shows only what {name}’s family chose. Not medical advice.</p>
        <div className="stack push no-print">
          <PrintButton />
          <button type="button" className="btn outline" onClick={() => go(false)}>Change what it shows</button>
          <p className="note">To send it, choose “Save as PDF” when you print, then attach the file to a message.</p>
        </div>
      </>
    );
  }

  return (
    <>
      <Head title="A page for school" sub={`Pick what ${name}’s school or nursery needs. Nothing else is shown.`} />
      <div>
        {parts.map((p) => (
          <label key={p.label} className="switch">{p.label}
            <input type="checkbox" checked={!off.includes(p.label)} onChange={(e) => setOff((o) => (e.target.checked ? o.filter((l) => l !== p.label) : [...o, p.label]))} />
          </label>
        ))}
      </div>
      <div className="stack">
        <label className="field"><span>Support plan</span><textarea value={support} onChange={(e) => setSupport(e.target.value)} placeholder="Leave empty if there is none" /></label>
        <label className="field"><span>What helps on a hard day</span><textarea value={hardDay} onChange={(e) => setHardDay(e.target.value)} placeholder="For example, a quiet room" /></label>
        <p className="small muted">SEEN does not keep these two answers. They are only on the page you print.</p>
      </div>
      <button type="button" className="btn push" disabled={!shown.length} onClick={() => go(true)}>Make the page</button>
    </>
  );
}
