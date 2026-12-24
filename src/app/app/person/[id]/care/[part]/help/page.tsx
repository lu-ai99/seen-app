import { notFound } from "next/navigation";
import { Phone } from "lucide-react";
import { Back } from "@/components/ui";
import { getPerson } from "@/lib/family";
import { firstName } from "@/lib/names";

export const metadata = { title: "Get help now" };

/** The wording comes from the confirmed drawing. Do not change it without a doctor. */
export default async function Help({ params }: { params: Promise<{ id: string; part: string }> }) {
  const { id, part } = await params;
  const { person: p, isMe } = await getPerson(id);
  if (part !== "after_birth" || !isMe) notFound();
  const name = p.emergency_contact_name && firstName(p.emergency_contact_name).replace(/,$/, "");
  return (
    <>
      <Back white href={`/app/person/${id}/care/after_birth`} />
      <div className="emergency">
        <header className="stack tight"><h1>Get help now</h1><p>Do not wait for the app</p></header>
        <div className="fact white"><span>Call for help if you have:</span><div>{"Heavy bleeding\nChest pain or trouble breathing\nA very bad headache, or a fit\nThoughts of hurting yourself or your baby"}</div></div>
        <div className="stack">
          <a className="btn white" href="tel:112"><Phone aria-hidden />Call 112</a>
          <p className="small">112 is the emergency number in every country of the European Union. Somewhere else, call your country’s own emergency number.</p>
          {p.emergency_contact_phone && <a className="btn outline" href={`tel:${p.emergency_contact_phone.replace(/[^\d+]/g, "")}`}>Call {name || "my contact"}</a>}
        </div>
        <p className="small">This list is a draft. A doctor must check it before anyone uses the app.</p>
      </div>
    </>
  );
}
