"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { addPaperPage, addPicture } from "@/app/app/care-actions";

const MAX = 10 * 1024 * 1024;

/** Redrawn, so the place and time a phone hides inside its photos are gone. */
async function clean(file: File) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No picture"))), "image/jpeg", 0.88));
}

/** Uploads first, then saves the row. If the row is refused, the file is taken away again. */
async function keep(familyId: string, file: Blob, ending: string, save: (path: string) => Promise<{ error?: string }>) {
  const bucket = createClient().storage.from("records");
  const path = `${familyId}/${crypto.randomUUID()}.${ending}`;
  const { error } = await bucket.upload(path, file, { contentType: file.type });
  if (error) return { error: "That was not saved. Check your connection and try again." };
  const result = await save(path);
  if (result.error) await bucket.remove([path]);
  return result;
}

export function AddPicture({ familyId, personId }: { familyId: string; personId: string }) {
  const router = useRouter();
  const [note, setNote] = useState<{ error?: string; saved?: boolean }>({});
  const [busy, setBusy] = useState(false);
  const [turn, setTurn] = useState(0);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const file = data.get("file") as File;
    data.delete("file");
    setBusy(true); setNote({});
    try {
      const picture = await clean(file).catch(() => null);
      const result = picture ? await keep(familyId, picture, "jpg", (path) => { data.set("file_path", path); return addPicture(data); }) : { error: "That photo could not be opened. Please try another one." };
      setNote(result.error ? result : { saved: true });
      if (!result.error) { setTurn((n) => n + 1); router.refresh(); }
    } catch { setNote({ error: "That was not saved. Check your connection and try again." }); } finally { setBusy(false); }
  }
  return (
    <form key={turn} onSubmit={save} className="stack">
      <input type="hidden" name="person_id" value={personId} />
      <label className="field"><span>The picture</span><input type="file" name="file" accept="image/*" required /></label>
      <label className="field"><span>What does it show?</span><input name="title" required maxLength={200} placeholder="For example, rash on the left arm" /></label>
      <label className="field"><span>When was it taken?</span><input type="date" name="taken_on" /></label>
      {note.error && <p className="message problem" role="alert">{note.error}</p>}
      {note.saved && <p className="message" role="status">Saved.</p>}
      <button className="btn" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save this picture"}</button>
    </form>
  );
}

export function AddPage({ familyId, recordId }: { familyId: string; recordId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(file: File) {
    setError("");
    if (file.size > MAX || !(file.type.startsWith("image/") || file.type === "application/pdf")) return setError("SEEN takes photos and PDFs up to 10 MB each.");
    setBusy(true);
    try {
      const data = new FormData();
      data.set("record_id", recordId);
      const ending = file.name.match(/\.([a-z0-9]{2,5})$/i)?.[1].toLowerCase() ?? (file.type === "application/pdf" ? "pdf" : "jpg");
      const result = await keep(familyId, file, ending, (path) => { data.set("file_path", path); return addPaperPage(data); });
      if (result.error) setError(result.error); else router.refresh();
    } catch { setError("That was not saved. Check your connection and try again."); } finally { setBusy(false); }
  }
  return (
    <>
      {busy ? <p className="muted" role="status">Saving…</p>
        : <label className="btn outline upload">Add another page<input type="file" accept="image/*,application/pdf" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) add(f); }} /></label>}
      {error && <p className="message problem" role="alert">{error}</p>}
    </>
  );
}
