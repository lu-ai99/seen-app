import { redirect } from "next/navigation";
import { Baby, CalendarDays, Flower2, HeartHandshake, Lock, NotebookPen } from "lucide-react";
import { Back, Head, Message, Point, Tile } from "@/components/ui";
import { Submit } from "@/components/buttons";
import { getPerson, requireFamily, womenParts } from "@/lib/family";
import { formatDate, pregnancyProgress } from "@/lib/constants";
import { setWomenParts } from "../../../care-actions";

export const metadata = { title: "Women’s health" };

export default async function Women({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { id } = await params;
  const { saved, error } = await searchParams;
  const { supabase } = await requireFamily();
  const { isMe, person } = await getPerson(id);
  if (!isMe || person.sex === "male") redirect("/app");
  const [on, period, pregnancy] = await Promise.all([
    womenParts(),
    supabase.from("periods").select("started_on").eq("person_id", id).order("started_on", { ascending: false }).limit(1),
    supabase.from("pregnancies").select("id, due_date").eq("person_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1),
  ]);
  if (period.error || pregnancy.error) throw new Error("Could not load women’s health");
  const pg = pregnancy.data[0], last = period.data[0]?.started_on;
  const page = `/app/person/${id}/women`;
  const parts = [["periods", "Periods"], ["pcos", "PCOS"], ["sexual_health", "Sexual health"], ["pregnancy", "Pregnancy"], ["after_birth", "After the birth"]];
  return (
    <>
      <Back href="/app/me" />
      <Head title="Women’s health" sub="Turn on only what you need." />
      <Message error={error} saved={saved && "Saved."} />
      {on.length > 0 ? (
        <section className="section">
          <h2>My parts</h2>
          <div className="tiles">
            {on.includes("periods") && <Tile href={`/app/person/${id}/periods`} tone="lilac" icon={CalendarDays} title="Periods" sub={last ? `Last one started ${formatDate(last)}` : "Nothing yet"} />}
            {on.includes("pcos") && <Tile href={`/app/person/${id}/care/pcos`} tone="tint" icon={NotebookPen} title="PCOS" sub="Tests, scans, medicines, symptoms" />}
            {on.includes("sexual_health") && <Tile href={`/app/person/${id}/care/sexual_health`} icon={Flower2} title="Sexual health" sub="Tests, contraception, visits" />}
            {on.includes("pregnancy") && <Tile href={pg ? `/app/person/${id}/pregnancy?id=${pg.id}` : `/app/person/${id}/pregnancy/new`} tone="lime" icon={Baby} title="Pregnancy" sub={pg ? pregnancyProgress(pg.due_date).weeksText : "Add a due date to start"} />}
            {on.includes("after_birth") && <Tile href={`/app/person/${id}/care/after_birth`} tone="teal" icon={HeartHandshake} title="After the birth" sub="Your own care" />}
          </div>
        </section>
      ) : <p className="note">Nothing is turned on.</p>}
      <Point icon={Lock} title="Only you, unless you share a part">They stay private even if you share the rest of your record</Point>
      <form key={on.join()} action={setWomenParts} className="stack">
        <input type="hidden" name="page" value={page} />
        <div>{parts.map(([v, l]) => <label key={v} className="switch">{l}<input type="checkbox" name="part" value={v} defaultChecked={on.includes(v)} /></label>)}</div>
        <p className="small muted">Turning a part off hides it. Its records are kept until you delete them.</p>
        <Submit>Save</Submit>
      </form>
    </>
  );
}
