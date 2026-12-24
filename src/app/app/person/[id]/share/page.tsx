import Link from "next/link";
import { redirect } from "next/navigation";
import { Eye, FileText, Globe } from "lucide-react";
import { Back, Head, Message, Point } from "@/components/ui";
import { SendLink, Submit } from "@/components/buttons";
import { DayChips } from "@/components/fields";
import { getPerson, requireFamily, siteOrigin } from "@/lib/family";
import { LINK_SECTIONS, PAPER_PARTS, formatDate } from "@/lib/constants";
import { getLimits } from "@/lib/plan";
import { PlanFull } from "@/components/PlanFull";
import { createShareLink, revokeShareLink } from "../../../actions";

export const metadata = { title: "Share" };

const KINDS = {
  summary: { title: "Share with a doctor", who: "doctor", send: "Health page", back: "summary" },
  emergency: { title: "Share the emergency card", who: "doctor", send: "Emergency card", back: "emergency" },
  school: { title: "Links for school", who: "school", send: "Page for school", back: "school" },
};

export default async function SharePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string; link?: string; stopped?: string; error?: string }>;
}) {
  const { id } = await params;
  const { kind, link: linkId, stopped, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { person, canEdit } = await getPerson(id);
  if (!canEdit) redirect("/app");
  const chosen = kind === "emergency" || kind === "school" ? kind : "summary";
  const look = KINDS[chosen];
  const here = `/app/person/${id}/share${chosen === "summary" ? "" : `?kind=${chosen}`}`;
  const { data: links, error: loadError } = await supabase.from("share_links").select("id, token, expires_at, record_ids, specialty").eq("person_id", id)
    .eq("kind", chosen).eq("revoked", false).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
  if (loadError) throw new Error("Could not load your links");
  const plan = chosen === "summary" && !person.from ? await getLimits() : null; // my plan says nothing about a person of another family
  const full = !!plan && plan.max_links !== null && links.length >= plan.max_links;
  const parts = PAPER_PARTS.filter((p) => !p.women || person.sex !== "male");
  const link = links.find((l) => l.id === linkId);
  const stop = (l: { id: string }, className: string, label: string) => (
    <form action={revokeShareLink}>
      <input type="hidden" name="id" value={l.id} /><input type="hidden" name="from" value={here} />
      <Submit className={className} busy="Stopping">{label}</Submit>
    </form>
  );

  if (link) {
    const url = `${await siteOrigin()}/s/${link.token}`;
    return (
      <>
        <Back href={here} />
        <Head title="Your link is ready" sub={`It works until ${formatDate(link.expires_at)}.`} />
        <Message error={error} />
        <div className="note"><p className="url">{url}</p></div>
        <div className="stack">
          <Point icon={Globe} title="No app or account needed">It opens in the {look.who}’s browser</Point>
          <Point icon={Eye} title="Anyone with the link can open it">Send it only to the {look.who}</Point>
        </div>
        <div className="stack push">
          <SendLink url={url} title={look.send} />
          <a className="btn outline" href={url} target="_blank" rel="noreferrer">See what the {look.who} sees</a>
          {stop(link, "btn dark", "Stop sharing now")}
        </div>
      </>
    );
  }

  return (
    <>
      <Back href={`/app/person/${id}/${look.back}`} />
      <Head title={look.title} sub={chosen === "summary" ? "Choose what they see. They can read it, not change it." : "They can read it, not change it."} />
      <Message error={error} saved={stopped && "The link no longer works."} />
      {chosen === "emergency" && <Point icon={FileText} title="They see the emergency card">Allergies, medicines, conditions, blood type and who to call. Private items stay off</Point>}
      {chosen === "school" && <Link className="btn" href={`/app/person/${id}/school`}>Make a new page for school</Link>}
      {full && (
        <PlanFull title="Your doctor’s link is still open">
          Your {plan.name} plan has {plan.max_links === 1 ? "one link" : `${plan.max_links} links`} at a time. Send the same one again, or stop it below to make a new one.
        </PlanFull>
      )}
      {chosen !== "school" && !full && (
        <form action={createShareLink} className="stack">
          <input type="hidden" name="person_id" value={id} /><input type="hidden" name="kind" value={chosen} />
          {chosen === "summary" && (
            <>
              <div>{LINK_SECTIONS.summary.map((o) => <label key={o.key} className="switch">{o.label}<input type="checkbox" name="show" value={o.key} defaultChecked /></label>)}</div>
              <fieldset><legend>Private parts</legend>
                <p className="small muted">Left out, unless you switch them on for this link.</p>
                {parts.map((p) => <label key={p.value} className="switch">{p.label}<input type="checkbox" name="private" value={p.value} /></label>)}
              </fieldset>
            </>
          )}
          {chosen === "summary" && <Link className="link" href={`/app/person/${id}/specialty`}>Pick the papers one by one instead</Link>}
          <DayChips value={chosen === "emergency" ? 30 : 1} />
          <Submit busy="Making it">Make the link</Submit>
        </form>
      )}
      {links.length > 0 && (
        <section>
          <h2>Links that work now</h2>
          {links.map((l) => (
            <div key={l.id} className="line">
              <Link className="link" href={`${here}${chosen === "summary" ? "?" : "&"}link=${l.id}`}>{l.record_ids ? `${l.specialty ?? "Picked papers"}, until` : "Until"} {formatDate(l.expires_at)}</Link>
              {stop(l, "link", "Stop")}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
