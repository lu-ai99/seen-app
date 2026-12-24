import { redirect } from "next/navigation";
import { X } from "lucide-react";
import { Back, Head, Message } from "@/components/ui";
import { AddPicture } from "@/components/AddFile";
import { getPerson, isChild, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { formatDate } from "@/lib/constants";
import { removePicture } from "../../../care-actions";

export const metadata = { title: "Health pictures" };

export default async function Pictures({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ removed?: string; error?: string }> }) {
  const { id } = await params;
  const { removed, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, isMe, canEdit } = await getPerson(id);
  const { data, error: loadError } = await supabase.from("health_pictures").select("id, title, taken_on, file_path").eq("person_id", id).order("taken_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
  if (loadError) throw new Error("Could not load the pictures");
  if (!canEdit && !data.length) redirect(`/app/person/${id}`);
  // Private links that last ten minutes
  const { data: links } = data.length ? await supabase.storage.from("records").createSignedUrls(data.map((d) => d.file_path), 600) : { data: [] };
  return (
    <>
      <Back href={`/app/person/${id}/profile`} />
      <Head title={isMe ? "My health pictures" : `${firstName(person.full_name)}’s health pictures`} sub={isMe ? "Only you can see these pictures, unless you share them." : isChild(person) ? "Only the parents can see these. A helper and a school cannot." : canEdit ? "Seen only by those who keep this record." : "Shared with you to read."} />
      <Message error={error} saved={removed && "Removed."} />
      {data.map((d) => {
        const url = links?.find((l) => l.path === d.file_path)?.signedUrl;
        return (
          <figure key={d.id} className="picture">
            {/* eslint-disable-next-line @next/next/no-img-element -- private, short-lived link */}
            {url ? <a href={url} target="_blank" rel="noreferrer"><img className="preview" src={url} alt={d.title} /></a> : <p className="note">This picture could not be opened just now.</p>}
            <figcaption className="line">
              <span><strong>{d.title}</strong><br /><span className="small muted">{d.taken_on ? formatDate(d.taken_on) : "Date not recorded"}</span></span>
              {canEdit && <form action={removePicture}><input type="hidden" name="person_id" value={id} /><input type="hidden" name="id" value={d.id} /><button className="link icon-only" aria-label={`Remove ${d.title}`}><X aria-hidden /></button></form>}
            </figcaption>
          </figure>
        );
      })}
      {canEdit && (data.length ? <details><summary className="btn">Add a picture</summary><AddPicture familyId={person.family_id} personId={id} /></details> : <AddPicture familyId={person.family_id} personId={id} />)}
    </>
  );
}
