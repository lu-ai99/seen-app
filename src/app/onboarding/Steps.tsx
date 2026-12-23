"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Download, Lock, Share } from "lucide-react";
import { Head, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { completeOnboarding } from "./actions";

const WHO = [
  ["me", "Me"],
  ["partner", "My partner"],
  ["expecting", "I am expecting a baby"],
  ["children", "My children"],
  ["parent", "A parent I care for"],
] as const;

export function Steps({ joining, error }: { joining: boolean; error?: string }) {
  const [step, setStep] = useState(0);
  const [who, setWho] = useState<string[]>(["me"]);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const top = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, 0);
    top.current?.focus();
  }, [step]);
  const has = (w: string) => !joining && who.includes(w);
  const flip = (w: string) => setWho((all) => (all.includes(w) ? all.filter((x) => x !== w) : [...all, w]));
  const last = 2;
  const go = (to: number) => setStep(joining && to === 1 ? (to > step ? 2 : 0) : to);

  return (
    <form action={completeOnboarding} className="shell">
      {step > 0 && <button type="button" className="back" style={{ border: 0, cursor: "pointer" }} aria-label="Back" onClick={() => go(step - 1)}><ArrowLeft aria-hidden /></button>}
      <div ref={top} tabIndex={-1} style={{ outline: "none", display: "contents" }} />
      {error && <p className="message problem" role="alert">{error}</p>}

      {step === 0 && (
        <>
          <Head title="Your data, your choice" sub="Before you add anything, this is how SEEN treats it." />
          <div className="stack">
            {joining
              ? <Point icon={Lock} title="You are joining a family">You see the records this family keeps. They see what you add here.</Point>
              : <Point icon={Lock} title="Only you can see it">Nobody else, until you share or invite someone</Point>}
            <Point icon={Share} title="You choose what to share">And you can stop a link at any time</Point>
            <Point icon={Download} title="You can take it with you">Download your records, or delete any of them</Point>
          </div>
          <p className="note">SEEN stores the health records you choose to add, and keeps them in order. It never diagnoses and never replaces your doctor.</p>
          <div className="push"><button type="button" className="btn" onClick={() => go(1)}>I agree</button></div>
        </>
      )}
      {step > 0 && <input type="hidden" name="consent" value="on" />}

      {step === 1 && (
        <>
          <Head title="Who is SEEN for?" sub="Choose all that fit. You can change this later." />
          <div className="stack tight">
            {WHO.map(([value, label]) => (
              <label key={value} className="pick"><input type="checkbox" checked={who.includes(value)} onChange={() => flip(value)} />{label}<Check aria-hidden /></label>
            ))}
          </div>
          <div className="push"><button type="button" className="btn" onClick={() => go(2)}>Continue</button></div>
        </>
      )}

      {step === last && (
        <>
          <Head title={joining ? "What is your name?" : "A few details"} sub={joining ? "So the family knows who you are." : "Only your name is needed. The rest can wait."} />
          {who.map((w) => <input key={w} type="hidden" name="who" value={w} />)}
          <div className="stack">
            <label className="field"><span>Your name</span><input name="your_name" required maxLength={100} autoComplete="name" /></label>
            {!joining && (
              <>
                <label className="field"><span>Your date of birth</span><input type="date" name="birth_date" max={today} /></label>
                <label className="field"><span>Country you live in</span><input name="country" autoComplete="country-name" /></label>
              </>
            )}
          </div>
          {has("expecting") && (
            <section className="section">
              <h2>I am expecting a baby</h2>
              <label className="field"><span>Due date</span><input type="date" name="due_date" /></label>
              <p className="small muted">Add the date your doctor gave you. You can correct it later, or leave it empty for now.</p>
            </section>
          )}
          {has("children") && (
            <section className="section">
              <h2>My child</h2>
              <label className="field"><span>Name</span><input name="child_name" maxLength={100} /></label>
              <label className="field"><span>Date of birth</span><input type="date" name="child_birth_date" max={today} /></label>
              <p className="small muted">You can add more children afterwards.</p>
            </section>
          )}
          {has("parent") && (
            <section className="section">
              <h2>A parent I care for</h2>
              <label className="field"><span>Name</span><input name="parent_name" maxLength={100} /></label>
              <p className="small muted">Please ask them first. It is their record.</p>
            </section>
          )}
          <div className="push"><Submit busy="Starting">{joining ? "Join the family" : "Start"}</Submit></div>
        </>
      )}
    </form>
  );
}
