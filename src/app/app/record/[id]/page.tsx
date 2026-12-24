import { notFound } from "next/navigation";
import Link from "next/link";
import { Paperclip } from "lucide-react";
import { Back, Fact, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { DoctorSelect, PrivateSelect, SpecialtySelect, TypeChips } from "@/components/fields";
import { getPerson, requireFamily } from "@/lib/family";
import { clock, formatDate, isPlanned, partLabel, readVisitNotes, specialtyName, typeLabel } from "@/lib/constants";
import { AddPage } from "@/components/AddFile";
import { AddToCalendar } from "@/components/AddToCalendar";
import { deleteRecord, updateRecord } from "../../actions";

export const metadata = { title: "Record" };

export default async function RecordPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const { edit, saved, error } = await searchParams;
  const { supabase, familyId } = await requireFamily();
  const [{ data: r }, { data: doctors }] = await Promise.all([
    supabase.from("records").select("*").eq("id", id).eq("family_id", familyId).maybeSingle(),
    supabase.from("doctors").select("id, name, specialty").eq("family_id", familyId).order("name"),
  ]);
  if (!r) notFound();
  const { person, isMe, canEdit } = await getPerson(r.person_id);

  if (edit && canEdit) {
    return (
      <>
        <Back href={`/app/record/${id}`} />
        <Head title="Change something" sub="Leave anything you don’t know empty." />
        <Message error={error} />
        <form action={updateRecord} className="stack">
          <input type="hidden" name="id" value={id} />
          <TypeChips value={r.type} />
          <label className="field"><span>Name</span><input name="title" required maxLength={200} defaultValue={r.title} /></label>
          <label className="field"><span>Date on the paper</span><input type="date" name="record_date" defaultValue={r.record_date ?? ""} /></label>
          <label className="field"><span>What it says</span><textarea name="notes" defaultValue={r.notes ?? ""} /></label>
          <DoctorSelect doctors={doctors ?? []} value={r.doctor_id} />
          <SpecialtySelect value={r.specialty} />
          <PrivateSelect value={r.part} />
          <div className="two">
            <label className="field"><span>Clinic or lab</span><input name="provider" defaultValue={r.provider ?? ""} /></label>
            <label className="field"><span>Country</span><input name="country" defaultValue={r.country ?? ""} /></label>
          </div>
          <Submit>Save</Submit>
        </form>
      </>
    );
  }

  // The original opens through a private link that lasts ten minutes
  const signed = r.file_path ? (await supabase.storage.from("records").createSignedUrl(r.file_path, 600)).data?.signedUrl : null;
  const { data: more } = await supabase.from("record_papers").select("id, file_path, position").eq("record_id", id).order("position");
  const { data: moreLinks } = more?.length ? await supabase.storage.from("records").createSignedUrls(more.map((m) => m.file_path), 600) : { data: [] };
  const doctor = (doctors ?? []).find((d) => d.id === r.doctor_id);
  const visit = r.type === "visit" ? readVisitNotes(r.notes) : null;
  const planned = isPlanned(r);
  const isImage = /\.(jpe?g|png|webp|gif|avif)$/i.test(r.file_path ?? "");

  return (
    <>
      <Back href={isMe ? "/app/history" : `/app/history?person=${person.id}`} />
      <Head title={r.title} sub={[planned ? "Planned visit" : typeLabel(r.type), formatDate(r.record_date), clock(r.visit_time), r.country, !isMe && `for ${person.full_name}`].filter(Boolean).join(", ")} />
      <Message error={error} saved={saved && "Saved."} />
      {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived link */}
      {signed && isImage && <a href={signed} target="_blank" rel="noreferrer"><img className="preview" src={signed} alt="The original paper" /></a>}
      <div className="stack tight">
        {visit && (visit.sideEffect || visit.question || visit.missing) ? (
          <>
            {visit.reason && <Fact label="Reason for this visit">{visit.reason}</Fact>}
            {visit.sideEffect && <Fact label="Side effect I noticed">{visit.sideEffect}</Fact>}
            {visit.question && <Fact label="My question" tone="lime">{visit.question}</Fact>}
            {visit.missing && <Fact label="Missing">{visit.missing}</Fact>}
          </>
        ) : r.notes && <Fact label={r.type === "visit" ? "About this visit" : "What it says"} tone={r.type === "prescription" ? "tint" : "grey"}>{visit?.reason || r.notes}</Fact>}
        {(doctor || r.specialty) && <Fact label="Doctor">{[doctor?.name, specialtyName(doctor?.specialty ?? r.specialty)].filter(Boolean).join(", ")}</Fact>}
        {r.provider && <Fact label="Clinic or lab">{r.provider}</Fact>}
        {canEdit && r.part && <Fact label="Private">{partLabel(r.part)}</Fact>}
        {r.original_language && <Fact label="Language of the paper">{r.original_language}</Fact>}
      </div>
      {planned && <AddToCalendar id={id} date={r.record_date!} time={clock(r.visit_time)} place={r.provider} doctor={doctor?.name ?? specialtyName(r.specialty)} />}
      {canEdit && r.type === "lab" && <Link className="btn outline" href={`/app/person/${person.id}/results?add=1&record=${id}`}>Write down a number from it</Link>}
      {signed && <a className="btn" href={signed} target="_blank" rel="noreferrer"><Paperclip aria-hidden />Open the original paper</a>}
      {r.file_path && !signed && <p className="note">The original paper could not be opened just now. Please try again in a moment.</p>}
      {(moreLinks ?? []).map((l, i) => l.signedUrl && <a key={l.path} className="btn outline" href={l.signedUrl} target="_blank" rel="noreferrer"><Paperclip aria-hidden />Open page {i + 2}</a>)}
      {canEdit && r.file_path && <AddPage familyId={familyId} recordId={id} />}
      {!planned && r.notes && <p className="small muted">Written as it was added. Ask your doctor what it means.</p>}
      {canEdit && (
        <div className="stack push">
          <Link className="btn outline" href={planned ? `/app/visit?person=${person.id}&id=${id}` : `/app/record/${id}?edit=1`}>{planned ? "Prepare this visit" : "Change something"}</Link>
          <details>
            <summary className="link">Delete this record</summary>
            <form action={deleteRecord} className="stack">
              <input type="hidden" name="id" value={id} />
              <p className="note">It leaves your history, every page and every link at once. You can bring it back for 30 days, in My data.</p>
              <Submit className="btn dark" busy="Deleting">Yes, delete it</Submit>
            </form>
          </details>
        </div>
      )}
    </>
  );
}
