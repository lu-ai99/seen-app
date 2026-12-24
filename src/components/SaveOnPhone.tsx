"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SAVED, canSave, snapshot } from "@/lib/saved-pages";
import { formatDate, todayIso } from "@/lib/constants";

/** Keeps the page as it is now on this phone, so it opens without internet. */
export function SaveOnPhone({ title }: { title: string }) {
  const path = usePathname();
  const [state, setState] = useState<"new" | "saving" | "saved" | "kept" | "failed" | "none">("new");
  useEffect(() => {
    if (!canSave()) { queueMicrotask(() => setState("none")); return; }
    caches.open(SAVED).then((c) => c.match(path)).then((hit) => { if (hit) setState("kept"); }).catch(() => {});
  }, [path]);

  async function save() {
    setState("saving");
    try {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const page = new Response(snapshot(title, formatDate(todayIso())), { headers: { "Content-Type": "text/html; charset=utf-8", "X-Seen-Title": encodeURIComponent(title) } });
      await (await caches.open(SAVED)).put(path, page);
      setState("saved");
    } catch { setState("failed"); }
  }
  async function remove() {
    await (await caches.open(SAVED)).delete(path);
    setState("new");
  }

  if (state === "none") return null;
  const kept = state === "saved" || state === "kept";
  return (
    <>
      <button type="button" className="btn outline" onClick={save} disabled={state === "saving"}>{state === "saving" ? "Saving…" : kept ? "Save it again" : "Save on this phone"}</button>
      {state === "saved" && <p className="message" role="status">Saved. It opens even without internet, at this same address. Anyone who can unlock this phone can read it.</p>}
      {state === "failed" && <p className="message problem" role="alert">It was not saved. Please try again.</p>}
      {kept && <button type="button" className="link" onClick={remove}>Remove it from this phone</button>}
    </>
  );
}
