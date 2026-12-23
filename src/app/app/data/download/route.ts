import { getPeople, photoUrl, requireFamily } from "@/lib/family";
import { formatDate, specialtyName, todayIso, typeLabel } from "@/lib/constants";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const list = (title: string, items: string[]) => (items.length ? `<h3>${esc(title)}</h3><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const text = (...parts: unknown[]) => parts.filter(Boolean).map(esc).join(", ");

type Row = Record<string, string | number | null>;
const PAGE = 1000;

/** Every record I look after, as one readable file that opens in any browser. */
export async function GET() {
  const { supabase, user, familyName } = await requireFamily();
  // Only the records this person looks after. What others shared to read is not theirs to take away.
  const people = (await getPeople()).people.filter((p) => p.canEdit);
  const mine = people.map((p) => p.id);
  const all = async (table: string, order: string) => {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase.from(table).select("*").in(table === "doctors" ? "owner_user_id" : "person_id", table === "doctors" ? [user.id] : mine).order(order).order("id").range(from, from + PAGE - 1);
      if (error) throw new Error(`Could not read ${table}`);
      rows.push(...(data as Row[]));
      if (data.length < PAGE) return rows;
    }
  };
  const [records, meds, conditions, allergies, growth, pregnancies, doctors] = await Promise.all([
    all("records", "record_date"), all("medications", "created_at"), all("conditions", "created_at"), all("allergies", "created_at"),
    all("growth_measurements", "measured_on"), all("pregnancies", "created_at"), all("doctors", "name"),
  ]);
  const links = new Map<string, string>();
  const paths = records.map((r) => r.file_path).filter(Boolean) as string[];
  for (let i = 0; i < paths.length; i += 500) {
    const { data, error } = await supabase.storage.from("records").createSignedUrls(paths.slice(i, i + 500), 86400);
    if (error) throw new Error("Could not read the original papers");
    data.forEach((s) => { if (s.path && s.signedUrl) links.set(s.path, s.signedUrl); });
  }

  const photos = new Map(await Promise.all(people.map(async (p) => [p.id, await photoUrl(p.id, 86400)] as const)));

  const sections = people.map((p) => {
    const of = (rows: Row[]) => rows.filter((r) => r.person_id === p.id);
    return `<section><h2>${esc(p.full_name)}</h2><p>${text(p.relationship, p.birth_date && `born ${formatDate(p.birth_date)}`, p.sex, p.home_country, p.blood_type && `blood type ${p.blood_type}`)}</p>`
      + (photos.get(p.id) ? `<p><a href="${esc(photos.get(p.id))}">Photo</a></p>` : "")
      + list("In an emergency", [text(p.emergency_contact_name, p.emergency_contact_phone), esc(p.emergency_notes)].filter(Boolean))
      + list("Allergies", of(allergies).map((a) => text(a.substance, a.reaction)))
      + list("Medicines", of(meds).map((m) => text(m.local_name, m.strength, m.generic_name, m.country, !m.is_current && "not current")))
      + list("Conditions", of(conditions).map((c) => text(c.name, c.since && `since ${c.since}`)))
      + list("Pregnancies", of(pregnancies).map((g) => text(`due ${formatDate(String(g.due_date))}`, g.status) + (g.notes ? `<pre>${esc(g.notes)}</pre>` : "")))
      + list("Growth", of(growth).map((g) => text(formatDate(String(g.measured_on)), g.weight_kg && `${g.weight_kg} kg`, g.height_cm && `${g.height_cm} cm tall`, g.head_cm && `head ${g.head_cm} cm`)))
      + list("Records", of(records).map((r) => {
        const link = links.get(String(r.file_path));
        return `<strong>${esc(r.title)}</strong> (${esc(typeLabel(String(r.type)))}) ${text(formatDate(r.record_date as string | null), r.provider, specialtyName(r.specialty as string | null), r.country, r.original_language)}`
          + (r.notes ? `<pre>${esc(r.notes)}</pre>` : "")
          + (r.file_path ? `<br>${link ? `<a href="${esc(link)}">Original paper</a>` : "The original paper could not be linked"}` : "");
      }))
      + "</section>";
  }).join("");

  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SEEN records</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 20px;color:#101b35}pre{white-space:pre-wrap;font:inherit;margin:4px 0}section{border-top:2px solid #101b35;margin-top:32px}</style>
<h1>${esc(familyName)}</h1><p>Downloaded from SEEN on ${formatDate(todayIso())}. Not medical advice. Links to original papers work for 24 hours.</p>
${sections}${doctors.length ? `<section>${list("Doctors", doctors.map((d) => text(d.name, specialtyName(d.specialty as string | null), d.clinic, d.country, d.phone)))}</section>` : ""}</html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="seen-records-${todayIso()}.html"`, "Cache-Control": "private, no-store" },
  });
}
