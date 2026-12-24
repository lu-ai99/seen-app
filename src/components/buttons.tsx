"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { forgetSavedPages } from "@/lib/saved-pages";

/** Submit button that shows it is working, so nobody taps twice. */
export function Submit({ children, className = "btn", busy = "Saving" }: { children: React.ReactNode; className?: string; busy?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} type="submit" disabled={pending} aria-busy={pending}>{pending ? `${busy}…` : children}</button>;
}

/** A form that signs someone out. Pages saved on this phone go with them. */
export function ForgetSaved(props: React.ComponentProps<"form">) {
  return <form {...props} onSubmit={() => { forgetSavedPages().catch(() => {}); }} />;
}

export function PrintButton() {
  return <button type="button" className="btn outline" onClick={() => window.print()}>Print it</button>;
}

/** Opens the phone's share sheet, or copies the link where there isn't one. */
export function SendLink({ url, title }: { url: string; title: string }) {
  const [note, setNote] = useState("");
  async function send() {
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied. Paste it into a message.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Press and hold the link above to copy it.");
    }
  }
  return (
    <>
      <button type="button" className="btn" onClick={send}>Send it</button>
      {note && <p className="message" role="status">{note}</p>}
    </>
  );
}
