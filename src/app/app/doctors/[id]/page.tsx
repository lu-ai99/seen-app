import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { Back, Head, Message, RecordRow, type RecordRowData } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPeople, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate, isMentalHealth, specialtyName } from "@/lib/constants";
import { deleteDoctor } from "../../actions";

export const metadata = { title: "Doctor" };

export default async function DoctorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const { saved, error } = await searchParams;
  const { supabase, familyId, user } = await requireFamily();
  const [{ data: d }, { data: records }] = await Promise.all([
    supabase.from("doctors").select("*").eq("id", id).eq("family_id", familyId).maybeSingle(),
    supabase.from("records").select("id, type, title, record_date, country, person_id").eq("doctor_id", id).order("record_date", { ascending: false, nullsFirst: false }),
  ]);
  if (!d) notFound();
  const { people, me } = await getPeople();
  const rows = (records ?? []) as (RecordRowData & { person_id: string })[];
  const who = (pid: string) => (people.length > 1 ? (pid === me?.id ? "Me" : firstName(people.find((p) => p.id === pid)?.full_name ?? "")) : undefined);

  return (
    <>
      <Back href="/app/doctors" />
      <Head title={d.name} sub={[specialtyName(d.specialty), d.clinic, d.country].filter(Boolean).join(", ")} />
      <Message error={error} saved={saved && "Saved."} />
      {isMentalHealth(d.specialty) && <p className="note">These records stay off the page for doctors and off shared links, unless you add them yourself.</p>}
      {d.phone && <a className="btn outline" href={`tel:${d.phone.replace(/[^\d+]/g, "")}`}><Phone aria-hidden />Call {d.phone}</a>}
      <section>
        <h2>Records from this doctor</h2>
        {rows.map((r) => <RecordRow key={r.id} record={r} note={who(r.person_id)} />)}
        {!rows.length && <p className="note" style={{ marginTop: 12 }}>Nothing yet. When you add a paper, choose this doctor. Added {formatDate(d.created_at)}.</p>}
      </section>
      {d.owner_user_id === user.id && (
        <div className="stack push">
          <Link className="btn" href={`/app/visit?doctor=${id}`}>Prepare a visit</Link>
          <details>
            <summary className="link">Remove from my doctors</summary>
            <form action={deleteDoctor} className="stack">
              <input type="hidden" name="id" value={id} />
              <p className="note">The doctor leaves your list. Your records stay.</p>
              <Submit className="btn dark" busy="Removing">Yes, remove</Submit>
            </form>
          </details>
        </div>
      )}
    </>
  );
}
