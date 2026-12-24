import { redirect } from "next/navigation";
import { CircleCheck, Lock } from "lucide-react";
import Link from "next/link";
import { Back, Head, Message, Point } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPeople, requireFamily } from "@/lib/family";
import { getLimits, peopleFull } from "@/lib/plan";
import { PlanFull } from "@/components/PlanFull";
import { todayIso } from "@/lib/constants";
import { addPerson } from "../../actions";

export const metadata = { title: "Add someone" };

export default async function NewPerson({ searchParams }: { searchParams: Promise<{ kind?: string; error?: string }> }) {
  const { kind, error } = await searchParams;
  const { canAdd } = await requireFamily();
  if (!canAdd) redirect("/app");
  const { children } = await getPeople();

  const plan = await getLimits();
  if (plan && peopleFull(plan)) {
    return (
      <>
        <Back href="/app" />
        <Head title="Add someone" />
        <PlanFull title={`Your ${plan.name} plan is full`}>
          It has room for {plan.max_people === 1 ? "one person" : `${plan.max_people} people`}. Everyone you already added is still here, and you can still see, download and delete everything.
        </PlanFull>
      </>
    );
  }

  if (!kind) {
    return (
      <>
        <Back href="/app" />
        <Head title="Who do you want to add?" sub="Each person has a separate record." />
        <div className="stack tight">
          {[["child", "My child"], ["parent", "A parent I care for"], ["other", "Someone else"]].map(([k, label]) => (
            <Link key={k} className="pick" href={`/app/people/new?kind=${k}`}>{label}</Link>
          ))}
        </div>
      </>
    );
  }
  const child = kind === "child", parent = kind === "parent";
  return (
    <>
      <Back href="/app" />
      <Head title={child ? (children.length ? "Add another child" : "Add my child") : parent ? "A parent I care for" : "Add someone"}
        sub={parent ? "Please ask them first. It is their record." : "Two details are enough. The rest can wait."} />
      <Message error={error} />
      <form action={addPerson} className="stack">
        <input type="hidden" name="kind" value={kind} />
        <label className="field"><span>Name</span><input name="full_name" required maxLength={120} /></label>
        <label className="field"><span>Date of birth</span><input type="date" name="birth_date" max={todayIso()} /></label>
        {!child && <label className="field"><span>{parent ? "Mother or father" : "Who they are to you"}</span><input name="relationship" placeholder={parent ? "For example, my mother" : "For example, my sister"} /></label>}
        {!child && <label className="field"><span>Country they live in</span><input name="home_country" /></label>}
        <Point icon={CircleCheck} title="Nothing to set up again">Your account and family are ready</Point>
        <Point icon={Lock} title="Only you can see it">{child ? "You can add the other parent or a helper afterwards" : "Until you share it with someone"}</Point>
        {parent && (
          <fieldset><legend>How did they agree?</legend>
            <div className="chips">{["They told me", "They wrote it down", "I decide for them by law"].map((a) => <label key={a} className="chip"><input type="radio" name="agreed_how" value={a} required />{a}</label>)}</div>
          </fieldset>
        )}
        <Submit>Start the record</Submit>
      </form>
    </>
  );
}
