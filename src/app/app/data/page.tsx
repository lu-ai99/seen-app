import { Back, Fact, Head } from "@/components/ui";
import { requireFamily } from "@/lib/family";

export const metadata = { title: "My data" };

export default async function MyData() {
  const { supabase, familyId } = await requireFamily();
  const [records, papers] = await Promise.all([
    supabase.from("records").select("id", { count: "exact", head: true }).eq("family_id", familyId),
    supabase.from("records").select("id", { count: "exact", head: true }).eq("family_id", familyId).not("file_path", "is", null),
  ]);
  return (
    <>
      <Back href="/app/me" />
      <Head title="My data" sub="Free for everyone, always." />
      <div className="tiles">
        <Fact label="Records" tone="teal" big wide={false}>{records.count ?? "Unknown"}</Fact>
        <Fact label="Original papers" tone="lime" big wide={false}>{papers.count ?? "Unknown"}</Fact>
      </div>
      <a className="btn" href="/app/data/download" download>Download everything</a>
      <p className="note">You get one readable file with every record in this family. Links to your original papers inside it work for 24 hours, so save the papers you want to keep.</p>
      <p className="note">Anyone who opens the file can read it. Keep it somewhere private.</p>
    </>
  );
}
