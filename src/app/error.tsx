"use client";
import { useEffect } from "react";
import { Head } from "@/components/ui";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="shell">
      <Head title="Something went wrong" sub="Your saved records are safe. Check your connection and try again." />
      <button className="btn" onClick={() => retry()}>Try again</button>
    </main>
  );
}
