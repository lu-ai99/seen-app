"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type Filter = { key: string; question: string; /** Set apart when it hides something. */ set?: boolean; options: { label: string; sub?: string; href: string; on: boolean }[] };

/** One button for each filter. It opens the choices from the bottom, where a thumb reaches them. */
export function AnalyticsFilters({ filters }: { filters: Filter[] }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(filters[0].key);
  const shown = filters.find((f) => f.key === open) ?? filters[0];
  return (
    <>
      <div className="filters no-print" role="group" aria-label="Filters">
        {filters.map((f) => (
          <button key={f.key} type="button" className={`filter${f.set ? " set" : ""}`} aria-haspopup="dialog" aria-label={`${f.question} ${f.options.find((o) => o.on)?.label}`}
            onClick={() => { setOpen(f.key); sheet.current?.showModal(); }}>
            <span>{f.options.find((o) => o.on)?.label}</span><ChevronDown size={18} aria-hidden />
          </button>
        ))}
      </div>
      {/* The dialog has no padding of its own, so a tap on itself is a tap beside the choices */}
      <dialog ref={sheet} className="sheet" aria-labelledby="sheet-title" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div className="stack tight">
          <h2 id="sheet-title">{shown.question}</h2>
          {shown.options.map((o) => (
            <Link key={o.href} href={o.href} replace transitionTypes={["still"]} className="option" aria-current={o.on ? "true" : undefined} autoFocus={o.on} onClick={() => sheet.current?.close()}>
              <span>{o.label}{o.sub && <small>{o.sub}</small>}</span>{o.on && <Check aria-hidden />}
            </Link>
          ))}
        </div>
      </dialog>
    </>
  );
}
