import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Link2 } from "lucide-react";
import { requireFamily } from "@/lib/family";
import { Summary } from "@/components/Summary";
import { createShareLink } from "../../../actions";
import { PrintButton } from "@/components/PrintButton";

export default async function SummaryPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { id } = await params;
  const { token, error } = await searchParams;
  const { supabase, canEdit } = await requireFamily();

  const { data: person } = await supabase.from("people").select("*").eq("id", id).maybeSingle();
  if (!person) notFound();
  const [{ data: conditions }, { data: allergies }, { data: medications }, { data: records }] = await Promise.all([
    supabase.from("conditions").select("name, since").eq("person_id", id),
    supabase.from("allergies").select("substance, reaction").eq("person_id", id),
    supabase.from("medications").select("local_name, generic_name, strength, country").eq("person_id", id).eq("is_current", true),
    supabase.from("records").select("type, title, record_date, country, provider, notes, specialty").eq("person_id", id).order("record_date", { ascending: false, nullsFirst: false }),
  ]);

  const h = await headers();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <div className="no-print">
        <Link href={`/app/person/${id}`} className="small muted">← {person.full_name}</Link>
        <h1 style={{ margin: "14px 0 6px" }}>Ready for the doctor</h1>
        <p className="muted small">One clear page. Print it, save it as PDF, or share a secure link.</p>
        {error && <p className="alert section">{error}</p>}
        {token && (
          <div className="success section">
            <strong>Secure link ready.</strong> It expires in 48 hours.<br />
            <code style={{ wordBreak: "break-all" }}>{origin}/s/{token}</code>
          </div>
        )}
        <div className="row section">
          <PrintButton />
          {canEdit && (
            <form action={createShareLink} style={{ flex: 1 }}>
              <input type="hidden" name="person_id" value={id} />
              <button className="btn full"><Link2 size={16} />Share secure link</button>
            </form>
          )}
        </div>
      </div>
      <div className="section">
        <Summary preparedOn={today} data={{ person, conditions: conditions ?? [], allergies: allergies ?? [], medications: medications ?? [], records: records ?? [] }} />
      </div>
    </>
  );
}
