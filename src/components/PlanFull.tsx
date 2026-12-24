import Link from "next/link";

/** Says kindly that the plan is full, and what still works. */
export function PlanFull({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="fact tint stack" role="status">
      <h2>{title}</h2>
      <p>{children}</p>
      <Link className="btn dark" href="/app/plan">See my plan</Link>
    </section>
  );
}
