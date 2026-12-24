import { PlanFull } from "@/components/PlanFull";
import { planOf } from "@/lib/names";
import { plansWith } from "@/lib/plan";

/** Shown in place of a form when the plan does not open an extra for this person. `comes` starts the title: "A support plan comes". */
export async function ExtraClosed({ why, extra, comes, name, from, children }: { why: "person" | "extra"; extra: string; comes: string; name: string; from: string | null; children: React.ReactNode }) {
  const plans = why === "extra" ? await plansWith(extra) : null;
  return <PlanFull from={from} title={why === "person" ? `${planOf(from)} does not cover ${name}` : plans ? `${comes} with ${plans}` : "This is not open right now"}>{children}</PlanFull>;
}
