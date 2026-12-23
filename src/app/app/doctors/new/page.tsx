import Link from "next/link";
import { redirect } from "next/navigation";
import { Back, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { requireFamily } from "@/lib/family";
import { SPECIALTIES, SPECIALTY_GROUPS } from "@/lib/constants";
import { addDoctor } from "../../actions";

export const metadata = { title: "Add a doctor" };

export default async function NewDoctor({ searchParams }: { searchParams: Promise<{ specialty?: string; error?: string }> }) {
  const { specialty, error } = await searchParams;
  const { canEdit } = await requireFamily();
  if (!canEdit) redirect("/app/doctors");

  if (!specialty || !SPECIALTIES.includes(specialty)) {
    return (
      <>
        <Back href="/app/doctors" />
        <Head title="Which kind of doctor?" sub="Choose a specialty." />
        {SPECIALTY_GROUPS.map((g) => (
          <section key={g.group} className="section">
            <h2>{g.group}</h2>
            <div className="chips">{g.items.map((i) => <Link key={i} className="chip" href={`/app/doctors/new?specialty=${encodeURIComponent(i)}`}>{i}</Link>)}</div>
          </section>
        ))}
      </>
    );
  }
  return (
    <>
      <Back href="/app/doctors/new" />
      <Head title="Add a doctor" sub={specialty} />
      <Message error={error} />
      <form action={addDoctor} className="stack">
        <input type="hidden" name="specialty" value={specialty} />
        <label className="field"><span>Name</span><input name="name" required maxLength={120} /></label>
        <label className="field"><span>Clinic or hospital</span><input name="clinic" /></label>
        <label className="field"><span>Country</span><input name="country" /></label>
        <label className="field"><span>Phone</span><input name="phone" type="tel" /></label>
        <Submit>Save</Submit>
      </form>
    </>
  );
}
