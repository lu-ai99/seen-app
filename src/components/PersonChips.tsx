import Link from "next/link";
import type { Person } from "@/lib/family";
import { firstName } from "@/lib/names";

/** Switches a screen between the people in the family. */
export function PersonChips({ people, me, current, path }: { people: Person[]; me: Person | null; current: string; path: string }) {
  return (
    <nav className="chips" aria-label="Whose records">
      {[...people].sort((a, b) => Number(b.id === me?.id) - Number(a.id === me?.id)).map((p) => (
        <Link key={p.id} className="chip" href={`${path}?person=${p.id}`} aria-current={p.id === current ? "true" : undefined}>{p.id === me?.id ? "Me" : firstName(p.full_name)}</Link>
      ))}
    </nav>
  );
}
