import Link from "next/link";
import { Head } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="shell">
      <Head title="We can’t find that page" sub="It may have been moved or deleted, or the link is not complete." />
      <Link className="btn" href="/app">Go to my home</Link>
    </main>
  );
}
