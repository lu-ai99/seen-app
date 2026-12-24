import Link from "next/link";
import { after } from "next/server";
import { Back, Fact, Head, Message } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPeople, requireFamily } from "@/lib/family";
import { firstName } from "@/lib/names";
import { deleteForGood, restoreRecord } from "../actions";

export const metadata = { title: "My data" };
type Binned = { id: string; person_id: string; title: string; days_left: number };

export default async function MyData({ searchParams }: { searchParams: Promise<{ restored?: string; gone?: string; error?: string }> }) {
  const { restored, gone, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { people, me } = await getPeople();
  const mine = people.filter((p) => p.canEdit).map((p) => p.id);
  const [records, papers, bin] = await Promise.all([
    supabase.from("records").select("id", { count: "exact", head: true }).in("person_id", mine),
    supabase.from("records").select("id", { count: "exact", head: true }).in("person_id", mine).not("file_path", "is", null),
    supabase.rpc("my_bin"),
  ]);
  if (bin.error) throw new Error("Could not load what was deleted");
  // What has been in the bin for 30 days is removed for good, papers included
  after(async () => {
    const { data } = await supabase.rpc("empty_bin");
    if (data?.length) await supabase.storage.from("records").remove(data);
  });
  const whose = (id: string) => { const p = people.find((x) => x.id === id); return p && p.id !== me?.id ? `${firstName(p.full_name)}, ` : ""; };
  return (
    <>
      <Back href="/app/me" />
      <Head title="My data" sub="Free for everyone, always." />
      <Message error={error} saved={restored ? "It is back in the history." : gone && "It is deleted for good."} />
      <div className="tiles">
        <Fact label="Records" tone="teal" big wide={false}>{records.count ?? "Unknown"}</Fact>
        <Fact label="Original papers" tone="lime" big wide={false}>{papers.count ?? "Unknown"}</Fact>
      </div>
      <a className="btn" href="/app/data/download" download>Download everything</a>
      <p className="note">You get one readable file with every record you look after. What others shared with you stays with them. Links to your original papers inside it work for 24 hours, so save the papers you want to keep. Anyone who opens the file can read it.</p>

      <section>
        <h2>Deleted in the last 30 days</h2>
        {(bin.data as Binned[]).map((r) => (
          <div key={r.id} className="line">
            <span><strong>{r.title}</strong><br /><span className="small muted">{whose(r.person_id)}{r.days_left} {r.days_left === 1 ? "day" : "days"} left</span></span>
            <div className="ends">
              <form action={restoreRecord}><input type="hidden" name="id" value={r.id} /><Submit className="link" busy="Bringing it back">Bring it back</Submit></form>
              <details><summary className="link">Delete for good</summary>
                <form action={deleteForGood}><input type="hidden" name="id" value={r.id} /><p className="small">Nobody can bring it back.</p><Submit className="link" busy="Deleting">Yes, delete it</Submit></form>
              </details>
            </div>
          </div>
        ))}
        {!bin.data.length && <p className="muted">Nothing here</p>}
      </section>

      <section className="section">
        <h2>Leave SEEN</h2>
        <Link className="btn outline" href="/app/data/delete">Delete my account</Link>
      </section>
    </>
  );
}
