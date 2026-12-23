import Link from "next/link";
import { Back } from "@/components/ui";
import { DoctorPage } from "@/components/DoctorPage";
import { packVisitNotes, todayIso } from "@/lib/constants";

export const metadata = { title: "An example page" };
export const dynamic = "force-dynamic";

const daysFromNow = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** A made-up person, so anyone can see what a doctor gets before signing up. */
export default function Example() {
  const record = (type: string, title: string, days: number, notes: string | null = null) =>
    ({ type, title, record_date: daysFromNow(days), country: null, notes, specialty: null });
  return (
    <main className="shell">
      <Back href="/" />
      <p className="message">This is an example. Sara is not a real person.</p>
      <DoctorPage preparedOn={todayIso()} data={{
        person: { full_name: "Sara Sample", birth_date: daysFromNow(-29 * 365.25 - 90) },
        allergies: [{ substance: "Penicillin", reaction: null }],
        medications: [{ local_name: "Iron tablets", strength: "200 mg", generic_name: null, country: null }],
        conditions: [{ name: "Low iron", since: "2024" }],
        records: [
          record("visit", "Gynaecologist", 22, packVisitNotes({
            reason: "First visit. I am tired and my periods are heavy.", sideEffect: "Stomach pain after iron tablets",
            question: "Do I need to repeat my blood test?", missing: "Ultrasound from 2024, not found",
          })),
          record("lab", "Blood test", -21, "Haemoglobin 10.8 g/dL"),
          record("surgery", "Appendix removed", -2750),
        ],
      }} />
      <Link className="btn" href="/login">Get started</Link>
    </main>
  );
}
