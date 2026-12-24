import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Back, Fact, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPeople, getSharing } from "@/lib/family";
import { firstName } from "@/lib/names";
import { PRIVATE_PARTS, SHARE_LEVELS } from "@/lib/constants";
import { shareMyRecord, stopSharingMyRecord } from "../../actions";

export const metadata = { title: "What they can see" };

const SHOWN: Record<string, string> = {
  card: "Allergies, current medicines, conditions, blood type and who to call",
  page: "The emergency card, and one page with results, scans, vaccinations, visits and operations",
  everything: "Tests, scans, prescriptions, vaccinations, visits, original papers, allergies, medicines and conditions",
};

export default async function MemberPage({ params, searchParams }: {
  params: Promise<{ member: string }>; searchParams: Promise<{ look?: string; saved?: string; stopped?: string; error?: string }>;
}) {
  const { member } = await params;
  const { look, saved, stopped, error } = await searchParams;
  const [{ me, others: people }, { othersFor, access, nameOf }] = await Promise.all([getPeople(), getSharing()]);
  if (!me) redirect("/app/family");
  if (!othersFor(me).some((m) => m.user_id === member)) notFound();
  const name = firstName(nameOf(member));
  const now = access.find((a) => a.person_id === me.id && a.user_id === member);
  const page = `/app/family/${member}`;
  const parts = PRIVATE_PARTS.filter((p) => !p.women || me.sex !== "male");
  const together = people.filter((p) => access.some((a) => a.person_id === p.id && a.user_id === member));

  if (look && now) {
    return (
      <>
        <Back href={page} />
        <Head title={`${name}’s view`} sub="What they can open of your own record." />
        <div className="stack tight">
          <Fact label={SHARE_LEVELS.find((l) => l.value === now.level)?.label ?? "Shared"} tone="midnight">{SHOWN[now.level]}</Fact>
          {parts.filter((p) => now.parts.includes(p.value)).map((p) => <Fact key={p.value} label={p.label} tone="lilac">{p.sub}</Fact>)}
          {together.map((p) => <Fact key={p.id} label={firstName(p.full_name)}>{access.some((a) => a.person_id === p.id && a.user_id === member && a.level === "manager") ? "Can see and edit" : "Can only read"}</Fact>)}
        </div>
        <p className="note">SEEN does not tell {name} that you kept anything private.</p>
        <Link className="btn push" href={page}>This is right</Link>
      </>
    );
  }

  return (
    <>
      <Back href="/app/family" />
      <Head title={`What ${name} can see`} sub={now ? "You can change this at any time." : "Nothing of your own record yet."} />
      <Message error={error} saved={saved ? "Saved." : stopped && `Sharing has stopped. ${name} can no longer open your record.`} />
      <form key={now ? `${now.level}${now.parts}` : "none"} action={shareMyRecord} className="stack">
        <input type="hidden" name="member" value={member} />
        <fieldset><legend>My own record</legend>
          <div className="stack tight">
            {SHARE_LEVELS.map((l) => (
              <label key={l.value} className="pick"><input type="radio" name="level" value={l.value} required defaultChecked={now?.level === l.value} />
                <span className="row-text"><strong>{l.label}</strong><span>{l.sub}</span></span></label>
            ))}
          </div>
        </fieldset>
        <fieldset><legend>Private parts</legend>
          <p className="small muted">Each one is shared only if you switch it on.</p>
          {parts.map((p) => (
            <label key={p.value} className="switch"><span className="row-text"><strong>{p.label}</strong><span>{p.sub}</span></span>
              <input type="checkbox" name="private" value={p.value} defaultChecked={now?.parts.includes(p.value)} /></label>
          ))}
        </fieldset>
        <Submit>{now ? "Save" : `Share with ${name}`}</Submit>
      </form>
      {now && (
        <div className="stack">
          <Link className="btn dark" href={`${page}?look=1`}>See what {name} sees</Link>
          <form action={stopSharingMyRecord}><input type="hidden" name="member" value={member} /><Submit className="btn outline" busy="Stopping">Stop sharing everything</Submit></form>
        </div>
      )}
      {together.length > 0 && <p className="note">This is only about your own record. {name} can still open {together.map((p) => firstName(p.full_name)).join(" and ")}.</p>}
    </>
  );
}
