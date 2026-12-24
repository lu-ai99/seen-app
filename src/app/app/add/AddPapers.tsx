"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Camera, CircleCheck, FileText, Files, Images, X } from "lucide-react";
import { Head, Point } from "@/components/ui";
import { PlanFull } from "@/components/PlanFull";
import { DoctorSelect, PrivateSelect, SpecialtySelect, TypeChips, type DoctorOption } from "@/components/fields";
import { planOf } from "@/lib/names";
import { createClient } from "@/lib/supabase/client";
import { addRecord } from "../actions";

const MAX = 10 * 1024 * 1024;

type Props = {
  personId: string; type?: string; pregnancyId?: string; part?: string; doctors: DoctorOption[];
  /** room: how many more papers fit in the plan. -1 when the plan does not cover this person, empty when there is no limit. */
  people: { id: string; name: string; familyId: string; from: string | null; room: number | null }[];
};

/** A small picture of the file, for as long as it is on screen. */
function usePreview(file: File | null | undefined) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be made and released with the file
    setPreview(url);
    return () => { URL.revokeObjectURL(url); setPreview(null); };
  }, [file]);
  return preview;
}

function Thumb({ file, number, onRemove }: { file: File; number: number; onRemove: () => void }) {
  const preview = usePreview(file);
  return (
    <li className="thumb">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen photo */}
      {preview ? <img src={preview} alt={`Paper ${number}`} /> : <span><FileText aria-hidden />{file.name}</span>}
      <button type="button" aria-label={`Leave out paper ${number}`} onClick={onRemove}><X aria-hidden /></button>
    </li>
  );
}

/** Gather one or more papers, then say what each one is before it is saved. */
export function AddPapers({ personId, type, pregnancyId, part, doctors, people }: Props) {
  const [picked, setPicked] = useState<{ id: string; file: File }[]>([]);
  const [queue, setQueue] = useState<(File | null)[]>([]);
  const [saved, setSaved] = useState(0);
  const [total, setTotal] = useState(0);
  const [forWhom, setForWhom] = useState(personId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = queue[0];
  const chosen = people.find((p) => p.id === forWhom);
  const room = chosen?.room ?? null; // read again from the server after each paper is saved
  const paused = room === -1, noRoom = room === 0;
  const plan = planOf(chosen?.from), yours = plan.replace(/^./, (c) => c.toLowerCase());
  const preview = usePreview(file);

  function choose(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = ""; // so the same photo can be chosen again after it was left out
    if (!files.length) return;
    const good = files.filter((f) => f.size <= MAX && (f.type.startsWith("image/") || f.type === "application/pdf"));
    setError(good.length < files.length ? "Some files were left out. SEEN takes photos and PDFs up to 10 MB each." : "");
    if (good.length) {
      setPicked((p) => [...p, ...good.map((f) => ({ id: crypto.randomUUID(), file: f }))]);
      setSaved(0);
    }
  }

  function check(papers: (File | null)[]) {
    setQueue(papers);
    setTotal(papers.length);
    setSaved(0);
    setPicked([]);
    setError("");
    window.scrollTo(0, 0);
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget);
    let path: string | null = null;
    const bucket = createClient().storage.from("records");
    try {
      if (file) {
        const name = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
        // Private storage has one folder for each family, and a paper goes to the family of the person it is about
        path = `${people.find((p) => p.id === data.get("person_id"))!.familyId}/${crypto.randomUUID()}-${name}`;
        const { error: uploadError } = await bucket.upload(path, file, { contentType: file.type });
        if (uploadError) { path = null; throw uploadError; }
        data.set("file_path", path);
      }
      const result = await addRecord(data);
      if (result.error) {
        setError(result.error);
        if (path) await bucket.remove([path]);
        return;
      }
      setSaved((n) => n + 1);
      setQueue((q) => q.slice(1));
      window.scrollTo(0, 0);
    } catch {
      setError("That was not saved. Check your connection and try again. What you wrote is still here.");
    } finally {
      setBusy(false);
    }
  }

  const problem = error && <p className="message problem" role="alert">{error}</p>;

  if (queue.length) {
    return (
      <>
      <Head title="What is this paper?" sub={total > 1 ? `Paper ${saved + 1} of ${total}` : "Check it before it is saved."} />
        {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen photo */}
        {file && (preview ? <img className="preview" src={preview} alt="The paper you chose" /> : <Point icon={FileText} title={file.name} />)}
        <form key={saved} onSubmit={save} className="stack">
          {pregnancyId && forWhom === personId && <input type="hidden" name="pregnancy_id" value={pregnancyId} />}
          {people.length > 1 && !pregnancyId ? (
            <label className="field"><span>Who is it for?</span>
              <select name="person_id" value={forWhom} onChange={(e) => setForWhom(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
          ) : <input type="hidden" name="person_id" value={personId} />}
          <TypeChips value={type ?? (pregnancyId ? "imaging" : "lab")} />
          <label className="field"><span>Name</span><input name="title" required maxLength={200} placeholder="For example, blood test" /></label>
          <label className="field"><span>Date on the paper</span><input type="date" name="record_date" /></label>
          <label className="field"><span>What it says</span><textarea name="notes" placeholder="Copy the numbers or the dose exactly as printed" /></label>
          <DoctorSelect doctors={doctors} />
          <SpecialtySelect value={pregnancyId ? "Gynaecologist" : null} />
          <PrivateSelect value={part} />
          <div className="two">
            <label className="field"><span>Clinic or lab</span><input name="provider" /></label>
            <label className="field"><span>Country</span><input name="country" /></label>
          </div>
          {!problem && paused && <p className="message" role="status">{plan} does not cover {chosen?.name}, so nothing new can be added.</p>}
          {!problem && noRoom && file && <p className="message" role="status">{plan} has no room for another paper. You can leave this one out.</p>}
          {problem}
          <button className="btn" disabled={busy || paused || (noRoom && !!file)} aria-busy={busy}>{busy ? "Saving…" : "Yes, save this paper"}</button>
          <button type="button" className="btn outline" disabled={busy} onClick={() => { setQueue((q) => q.slice(1)); setTotal((n) => n - 1); setError(""); }}>Leave this one out</button>
        </form>
      </>
    );
  }

  return (
    <>
      <Head title="Add your papers" sub="Any order, any language." />
      {saved > 0 && <p className="message" role="status">{saved === 1 ? "1 paper saved." : `${saved} papers saved.`}</p>}
      {picked.length > 0 && (
        <section className="section" aria-live="polite">
          <h2>{picked.length === 1 ? "1 paper added" : `${picked.length} papers added`}</h2>
          <ul className="thumbs">
            {picked.map((p, i) => <Thumb key={p.id} file={p.file} number={i + 1} onRemove={() => setPicked((all) => all.filter((x) => x.id !== p.id))} />)}
          </ul>
        </section>
      )}
      {problem}
      {paused && <PlanFull from={chosen?.from} title={`Nothing new for ${chosen?.name === "Me" ? "you" : chosen?.name} right now`}>{plan} does not cover this person. You can still see, download and delete everything, and allergies and medicines can always be added.</PlanFull>}
      {noRoom && <PlanFull from={chosen?.from} title={`${plan} is full of papers`}>Every paper is still here. You can still type details without a photo, or make room: delete a paper, then choose “Delete for good” in My data.</PlanFull>}
      {room !== null && room > 0 && <p className="note">{room === 1 ? `There is room for 1 more paper in ${yours}.` : `There is room for ${room} more papers in ${yours}.`}</p>}
      {!paused && !noRoom && <div className="stack tight">
        <label className={`camera teal${picked.length ? " short" : ""}`}><Camera aria-hidden />{picked.length ? "Take another photo" : "Take photos"}
          <input type="file" accept="image/*" capture="environment" onChange={(e) => choose(e.target)} /></label>
        <label className="library midnight">From my phone<Images aria-hidden />
          <input type="file" accept="image/*,application/pdf" multiple onChange={(e) => choose(e.target)} /></label>
      </div>}
      <div className="stack">
        <Point icon={Files} title="Tests, scans, prescriptions">Vaccination cards and visits too</Point>
        <Point icon={CircleCheck} title="You check before anything is saved">One paper at a time</Point>
      </div>
      <div className="stack push">
        {picked.length > 0
          ? <button type="button" className="btn dark" onClick={() => check(picked.map((p) => p.file))}>That’s all</button>
          : !paused && <button type="button" className="btn outline" onClick={() => check([null])}>I have no photo, let me type it</button>}
        {saved > 0 && <Link className="btn dark" href={pregnancyId ? `/app/person/${personId}/pregnancy?id=${pregnancyId}` : `/app/history?person=${forWhom}`}>See my papers</Link>}
      </div>
    </>
  );
}
