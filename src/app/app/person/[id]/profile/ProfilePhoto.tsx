"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const SIZE = 512;

/** A small square copy. Redrawing it also drops the place and time a phone hides inside its photos. */
async function square(file: File) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  canvas.getContext("2d")!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  image.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No picture"))), "image/jpeg", 0.85));
}

export function ProfilePhoto({ familyId, personId, name, url, canEdit }: { familyId: string; personId: string; name: string; url: string | null; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const folder = `${familyId}/photos/${personId}`;

  async function change(file: File | null) {
    setBusy(true);
    setError("");
    const bucket = createClient().storage.from("records");
    try {
      const picture = file && await square(file).catch(() => null);
      if (file && !picture) return setError("That photo could not be opened. Please try another one.");
      const { data: old, error: listError } = await bucket.list(folder);
      if (listError) throw listError;
      if (picture) {
        const { error: uploadError } = await bucket.upload(`${folder}/${crypto.randomUUID()}.jpg`, picture, { contentType: "image/jpeg" });
        if (uploadError) throw uploadError;
      }
      if (old.length) {
        const { error: removeError } = await bucket.remove(old.map((o) => `${folder}/${o.name}`));
        if (removeError) throw removeError;
      }
      router.refresh();
    } catch {
      setError("That did not work. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack tight">
      <div className="person">
        {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived link */}
        {url ? <img className="avatar" src={url} alt={`Photo of ${name}`} /> : <span className="avatar tint" aria-hidden>{name.trim().charAt(0).toUpperCase()}</span>}
        <div>
          <strong>{name}</strong>
          {canEdit && (busy ? <p className="muted" role="status">Saving…</p> : url
            ? <div><button type="button" className="link" onClick={() => change(null)}>Remove photo</button></div>
            : <div><label className="link upload">Add a photo<input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) change(f); }} /></label></div>)}
        </div>
      </div>
      {error && <p className="message problem" role="alert">{error}</p>}
    </div>
  );
}
