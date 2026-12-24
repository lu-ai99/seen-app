import { getPeople, photoUrl, requireFamily } from "@/lib/family";
import { CARE, areaLabel, type CarePart } from "@/lib/care";
import { clock, periodText, type Period, formatDate, specialtyName, todayIso, typeLabel } from "@/lib/constants";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const list = (title: string, items: string[]) => (items.length ? `<h3>${esc(title)}</h3><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const text = (...parts: unknown[]) => parts.filter(Boolean).map(esc).join(", ");

const CARE_NAMES: Record<CarePart, string> = { after_birth: "After the birth", pcos: "PCOS", sexual_health: "Sexual health", food: "Food", support: "Support plan" };

type Row = Record<string, string | number | null>;
const PAGE = 1000;

/** Every record I look after, as one readable file that opens in any browser. */
export async function GET() {
  const { supabase, user, home } = await requireFamily();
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
  const [records, meds, conditions, allergies, growth, pregnancies, doctors, notes, periods, entries, pictures, pages, values, items] = await Promise.all([
    all("records", "record_date"), all("medications", "created_at"), all("conditions", "created_at"), all("allergies", "created_at"),
    all("growth_measurements", "measured_on"), all("pregnancies", "created_at"), all("doctors", "name"),
    all("care_notes", "happened_on"), all("periods", "started_on"), all("health_entries", "created_at"), all("health_pictures", "created_at"), all("record_papers", "position"), all("lab_values", "measured_on"), all("condition_items", "created_at"),
  ]);
  const { data: details, error: detailsError } = await supabase.from("person_details").select("*").in("person_id", mine);
  if (detailsError) throw new Error("Could not read the details");
  const links = new Map<string, string>();
  const paths = [...records, ...pages, ...pictures].map((r) => r.file_path).filter(Boolean) as string[];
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
      + list("Medicines", of(meds).map((m) => text(m.local_name, m.strength, m.generic_name, m.country, m.started_on && `started ${formatDate(String(m.started_on))}`, m.stopped_on ? `stopped ${formatDate(String(m.stopped_on))}` : !m.is_current && "not current")))
      + list("Conditions", of(conditions).map((c) => {
        const kept = items.filter((i) => i.condition_id === c.id).map((i) => i.test_name ?? meds.find((m) => m.id === i.medication_id)?.local_name ?? records.find((r) => r.id === i.record_id)?.title);
        return text(c.name, c.since && `since ${c.since}`) + (kept.some(Boolean) ? `. Kept with it: ${text(...kept)}` : "");
      }))
      + list("Results", of(values).map((v) => text(`${v.name}: ${[v.printed, v.unit].filter(Boolean).join(" ")}`, v.printed_range && `range on the paper ${v.printed_range}`, formatDate(String(v.measured_on)))))
      + list("Pregnancies", of(pregnancies).map((g) => text(`due ${formatDate(String(g.due_date))}`, g.status) + (g.notes ? `<pre>${esc(g.notes)}</pre>` : "")))
      + list("Growth", of(growth).map((g) => text(formatDate(String(g.measured_on)), g.weight_kg && `${g.weight_kg} kg`, g.height_cm && `${g.height_cm} cm tall`, g.head_cm && `head ${g.head_cm} cm`)))
      + list("Notes", of(notes).map((n) => text(n.title, n.kind === "medicine" ? n.amount ?? "amount not recorded" : n.detail, n.after_what && `after ${n.after_what}`, formatDate(String(n.happened_on)), clock(n.happened_at as string | null), n.author_name && `written by ${n.author_name}`)))
      + list("Periods", of(periods).map((d) => text(formatDate(String(d.started_on)), periodText(d as unknown as Period), d.feeling)))
      + (Object.keys(CARE) as CarePart[]).map((k) => list(CARE_NAMES[k], of(entries).filter((e) => e.part === k).map((e) => text(`${areaLabel(k, String(e.area))}: ${e.title}`, e.detail, e.entry_date && formatDate(String(e.entry_date)))))).join("")
      + list("Details", of(details as Row[]).flatMap((d) => [d.insurance_number && text(`Insurance number ${d.insurance_number}`), d.agreed_how && text(`Agreed to this record: ${d.agreed_how}`, d.agreed_on && formatDate(String(d.agreed_on)))].filter((x) => !!x) as string[]))
      + list("Health pictures", of(pictures).map((h) => `${text(h.title, h.taken_on && formatDate(String(h.taken_on)))}${links.get(String(h.file_path)) ? ` <a href="${esc(links.get(String(h.file_path)))}">Open</a>` : ""}`))
      + list("Records", of(records).map((r) => {
        const link = links.get(String(r.file_path));
        return `<strong>${esc(r.title)}</strong> (${esc(typeLabel(String(r.type)))}) ${text(formatDate(r.record_date as string | null), clock(r.visit_time as string | null), r.provider, specialtyName(r.specialty as string | null), r.country, r.original_language)}`
          + (r.notes ? `<pre>${esc(r.notes)}</pre>` : "")
          + (r.file_path ? `<br>${link ? `<a href="${esc(link)}">Original paper</a>` : "The original paper could not be linked"}` : "")
          + pages.filter((x) => x.record_id === r.id && links.get(String(x.file_path))).map((x, i) => ` <a href="${esc(links.get(String(x.file_path)))}">Page ${i + 2}</a>`).join("");
      }))
      + "</section>";
  }).join("");

  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SEEN records</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 20px;color:#101b35}pre{white-space:pre-wrap;font:inherit;margin:4px 0}section{border-top:2px solid #101b35;margin-top:32px}</style>
<h1>${esc(home.name)}</h1><p>Downloaded from SEEN on ${formatDate(todayIso())}. Not medical advice. Links to original papers work for 24 hours.</p>
${sections}${doctors.length ? `<section>${list("Doctors", doctors.map((d) => text(d.name, specialtyName(d.specialty as string | null), d.clinic, d.country, d.phone)))}</section>` : ""}</html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="seen-records-${todayIso()}.html"`, "Cache-Control": "private, no-store" },
  });
}
