import Link from "next/link";
import { Back, Fact, Head, Message } from "@/components/ui";
import { ForgetSaved, Submit } from "@/components/buttons";
import { requireFamily } from "@/lib/family";
import { deleteAccount } from "../../actions";

export const metadata = { title: "Delete my account" };
type Preview = { records: number; deleted: { id: string; full_name: string; mine: boolean }[]; kept: { id: string; full_name: string }[] };

export default async function DeleteAccount({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { supabase } = await requireFamily();
  const { data, error: loadError } = await supabase.rpc("account_deletion_preview");
  if (loadError) throw new Error("Could not load what would be deleted");
  const { records, deleted, kept } = data as Preview;
  const others = deleted.filter((p) => !p.mine).map((p) => p.full_name);
  return (
    <>
      <Back href="/app/data" />
      <Head title="Delete my account?" sub="This cannot be undone" />
      <Message error={error} />
      <div className="stack tight">
        <Fact label={records === 1 ? "Your 1 record and its papers" : `Your ${records} records and papers`}>Removed from SEEN within a day</Fact>
        <Fact label="Every link you sent">Stops working at once</Fact>
        <Fact label="Safety copies">Gone within 30 days</Fact>
        {others.length > 0 && <Fact label="Also deleted, because only you look after them" tone="midnight">{others.join("\n")}</Fact>}
        {kept.length > 0 && <Fact label="Stays with the other parent" tone="tint">{kept.map((p) => p.full_name).join("\n")}</Fact>}
      </div>
      {others.length > 0 && (
        <>
          <p className="note">To keep these records, give them to someone you trust before you delete your account.</p>
          <Link className="btn outline" href="/app/takeover">Choose who takes over</Link>
        </>
      )}
      <p className="note">Download everything first, so you keep a copy.</p>
      <a className="btn" href="/app/data/download" download>Download everything</a>
      <ForgetSaved action={deleteAccount} className="stack">
        <label className="tick"><input type="checkbox" name="confirm" required /><span>I understand that nobody can bring this back.</span></label>
        <Submit className="btn dark" busy="Deleting">Delete my account</Submit>
      </ForgetSaved>
      <Link className="btn outline" href="/app">Keep my account</Link>
    </>
  );
}
