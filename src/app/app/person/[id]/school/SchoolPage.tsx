"use client";
import { useState } from "react";
import Link from "next/link";
import { Fact, Head } from "@/components/ui";
import { DayChips } from "@/components/fields";
import { PrintButton, Submit } from "@/components/buttons";
import { createShareLink } from "../../../actions";

type Part = { key: string; label: string; text: string };

/** Pick what the school needs, then send a link or print it. */
export function SchoolPage({ name, title, madeBy, parts, personId, canShare }: {
  name: string; title: string; madeBy: string; parts: Part[]; personId: string; canShare: boolean;
}) {
  // The support plan says the most about a child, so it starts switched off
  const [off, setOff] = useState<string[]>(["support"]);
  const [printing, setPrinting] = useState(false);
  const picked = parts.filter((p) => !off.includes(p.key));
  const go = (to: boolean) => { setPrinting(to); window.scrollTo(0, 0); };

  if (printing) {
    return (
      <>
        <Head title={title} sub={madeBy} />
        <div className="stack tight">
          {picked.map((p, i) => <Fact key={p.key} label={p.label} tone={p.key === "allergies" ? "midnight" : i % 2 ? "tint" : "grey"}>{p.text}</Fact>)}
        </div>
        <p className="small muted">This page shows only what {name}’s family chose. Not medical advice.</p>
        <div className="stack push no-print">
          <PrintButton />
          <button type="button" className="btn outline" onClick={() => go(false)}>Change what it shows</button>
        </div>
      </>
    );
  }

  return (
    <>
      <Head title="A page for school" sub={`Pick what ${name}’s school or nursery needs. Nothing else is shown.`} />
      <form action={createShareLink} className="stack">
        <input type="hidden" name="person_id" value={personId} /><input type="hidden" name="kind" value="school" />
        <div>
          {parts.map((p) => (
            <label key={p.key} className="switch">{p.label}
              <input type="checkbox" name="show" value={p.key} checked={!off.includes(p.key)} onChange={(e) => setOff((o) => (e.target.checked ? o.filter((l) => l !== p.key) : [...o, p.key]))} />
            </label>
          ))}
        </div>
        {canShare && !parts.some((p) => p.key === "support") && <Link className="link" href={`/app/person/${personId}/care/support`}>Write a support plan first</Link>}
        {canShare && <><DayChips value={30} /><Submit busy="Making it">Make the link</Submit></>}
        <button type="button" className={canShare ? "btn outline" : "btn"} disabled={!picked.length} onClick={() => go(true)}>Print it instead</button>
      </form>
    </>
  );
}
