import Link from "next/link";
import { redirect } from "next/navigation";
import { Eye, FileText, Globe, Lock } from "lucide-react";
import { Back, Head, Message, Point } from "@/components/ui";
import { SendLink, Submit } from "@/components/buttons";
import { getPerson, requireFamily, siteOrigin } from "@/lib/family";
import { formatDate } from "@/lib/constants";
import { createShareLink, revokeShareLink } from "../../../actions";

export const metadata = { title: "Share with a doctor" };

export default async function SharePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ kind?: string; link?: string; stopped?: string; error?: string }>;
}) {
  const { id } = await params;
  const { kind, link: linkId, stopped, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();
  if (!canEdit) redirect("/app");
  await getPerson(id);
  const emergency = kind === "emergency";
  const here = `/app/person/${id}/share${emergency ? "?kind=emergency" : ""}`;
  const { data: links, error: loadError } = await supabase.from("share_links").select("id, token, expires_at").eq("person_id", id)
    .eq("kind", emergency ? "emergency" : "summary").eq("revoked", false).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
  if (loadError) throw new Error("Could not load your links");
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
          <Point icon={Globe} title="No app or account needed">It opens in the doctor’s browser</Point>
          <Point icon={Eye} title="Anyone with the link can open it">Send it only to your doctor</Point>
        </div>
        <div className="stack push">
          <SendLink url={url} title={emergency ? "Emergency card" : "Health page"} />
          <a className="btn outline" href={url} target="_blank" rel="noreferrer">See what the doctor sees</a>
          {stop(link, "btn dark", "Stop sharing now")}
        </div>
      </>
    );
  }

  return (
    <>
      <Back href={`/app/person/${id}/${emergency ? "emergency" : "summary"}`} />
      <Head title={emergency ? "Share the emergency card" : "Share with a doctor"} sub="They can read it, not change it." />
      <Message error={error} saved={stopped && "The link no longer works."} />
      <div className="stack">
        {emergency
          ? <Point icon={FileText} title="They see the emergency card">Allergies, medicines, conditions, blood type and who to call</Point>
          : <Point icon={FileText} title="They see one page">Allergies, medicines, conditions, operations, results, vaccinations, visits and your question</Point>}
        {!emergency && <Point icon={Lock} title="Left out">Mental health visits and papers, original photos, and pregnancy weeks. <Link href={`/app/person/${id}/summary`} style={{ textDecoration: "underline" }}>Check the page first</Link></Point>}
      </div>
      <form action={createShareLink} className="stack">
        <input type="hidden" name="person_id" value={id} />
        <input type="hidden" name="kind" value={emergency ? "emergency" : "summary"} />
        <fieldset><legend>The link works for</legend>
          <div className="chips even">
            {[[1, "1 day"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => <label key={d} className="chip"><input type="radio" name="days" value={d} defaultChecked={d === (emergency ? 30 : 1)} />{l}</label>)}
          </div>
        </fieldset>
        <Submit busy="Making it">Make the link</Submit>
      </form>
      {links.length > 0 && (
        <section>
          <h2>Links that work now</h2>
          {links.map((l) => (
            <div key={l.id} className="line">
              <Link className="link" href={`${here}${emergency ? "&" : "?"}link=${l.id}`}>Until {formatDate(l.expires_at)}</Link>
              {stop(l, "link", "Stop")}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
