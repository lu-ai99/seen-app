"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Camera, CircleCheck, FileText, Files, Images } from "lucide-react";
import { Head, Point } from "@/components/ui";
import { DoctorSelect, SpecialtySelect, TypeChips, type DoctorOption } from "@/components/fields";
import { createClient } from "@/lib/supabase/client";
import { addRecord } from "../actions";

const MAX = 10 * 1024 * 1024;

type Props = {
  familyId: string; personId: string; type?: string; pregnancyId?: string; doctors: DoctorOption[]; people: { id: string; name: string }[];
};

/** Choose one or more papers, then say what each one is before it is saved. */
export function AddPapers({ familyId, personId, type, pregnancyId, doctors, people }: Props) {
  const [queue, setQueue] = useState<(File | null)[]>([]);
  const [saved, setSaved] = useState(0);
  const [total, setTotal] = useState(0);
  const [forWhom, setForWhom] = useState(personId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const file = queue[0];

  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be made and released with the file
    setPreview(url);
    return () => { URL.revokeObjectURL(url); setPreview(null); };
  }, [file]);

  function choose(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const good = files.filter((f) => f.size <= MAX && (f.type.startsWith("image/") || f.type === "application/pdf"));
    setError(good.length < files.length ? "Some files were left out. SEEN takes photos and PDFs up to 10 MB each." : "");
    if (good.length) { setQueue(good); setTotal(good.length); setSaved(0); }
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
        path = `${familyId}/${crypto.randomUUID()}-${name}`;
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
          <div className="two">
            <label className="field"><span>Clinic or lab</span><input name="provider" /></label>
            <label className="field"><span>Country</span><input name="country" /></label>
          </div>
          {problem}
          <button className="btn" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Yes, save this paper"}</button>
          <button type="button" className="btn outline" disabled={busy} onClick={() => { setQueue((q) => q.slice(1)); setTotal((n) => n - 1); setError(""); }}>Leave this one out</button>
        </form>
      </>
    );
  }

  return (
    <>
      <Head title="Add your papers" sub="Any order, any language." />
      {saved > 0 && <p className="message" role="status">{saved === 1 ? "1 paper saved." : `${saved} papers saved.`}</p>}
      {problem}
      <div className="stack tight">
        <label className="camera teal"><Camera aria-hidden />Take a photo
          <input type="file" accept="image/*" capture="environment" onChange={(e) => choose(e.target.files)} /></label>
        <label className="library midnight">From my phone<Images aria-hidden />
          <input type="file" accept="image/*,application/pdf" multiple onChange={(e) => choose(e.target.files)} /></label>
      </div>
      <div className="stack">
        <Point icon={Files} title="Tests, scans, prescriptions">Vaccination cards and visits too</Point>
        <Point icon={CircleCheck} title="You check each one">Before anything is saved</Point>
      </div>
      <div className="stack push">
        <button type="button" className="btn outline" onClick={() => { setQueue([null]); setTotal(1); setSaved(0); }}>I have no photo, let me type it</button>
        {saved > 0 && <Link className="btn dark" href={pregnancyId ? `/app/person/${personId}/pregnancy?id=${pregnancyId}` : `/app/history?person=${forWhom}`}>That’s all</Link>}
      </div>
    </>
  );
}
