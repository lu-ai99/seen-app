import Link from "next/link";

/** Says kindly that the plan is full, and what still works. `from` is set for a person of another family: my plan would not help there. */
export function PlanFull({ title, from, children }: { title: string; from?: string | null; children: React.ReactNode }) {
  return (
    <section className="fact tint stack" role="status">
      <h2>{title}</h2>
      <p>{children}</p>
      {!from && <Link className="btn dark" href="/app/plan">See my plan</Link>}
    </section>
  );
}
