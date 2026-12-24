export const SPECIALTY_GROUPS: { group: string; items: string[] }[] = [
  { group: "Everyday care", items: ["Family doctor", "Internal medicine", "Paediatrician", "Dentist"] },
  { group: "Women and pregnancy", items: ["Gynaecologist", "Midwife", "Fertility"] },
  { group: "Mind", items: ["Psychiatrist", "Psychologist"] },
  { group: "Heart, hormones and organs", items: ["Heart", "Diabetes and hormones", "Stomach", "Lungs", "Kidneys", "Urologist"] },
  { group: "Bones and movement", items: ["Orthopaedic", "Physiotherapist", "Rheumatologist"] },
  { group: "Skin, head and senses", items: ["Skin", "Nerves", "Eyes", "Ear, nose and throat"] },
  { group: "Other", items: ["Cancer care", "Allergy", "Surgeon", "Another kind"] },
];

export const SPECIALTIES = SPECIALTY_GROUPS.flatMap((g) => g.items);

/** Names used by the first version of SEEN, so older records still land in the right group. */
const OLD_SPECIALTIES: Record<string, string> = {
  "Family medicine / GP": "Family doctor",
  "Obstetrics & gynaecology": "Gynaecologist",
  Paediatrics: "Paediatrician",
  Neonatology: "Paediatrician",
  Cardiology: "Heart",
  Pulmonology: "Lungs",
  Endocrinology: "Diabetes and hormones",
  Gastroenterology: "Stomach",
  Orthopaedics: "Orthopaedic",
  Physiotherapy: "Physiotherapist",
  Rheumatology: "Rheumatologist",
  Neurology: "Nerves",
  "Psychiatry / psychology": "Psychiatrist",
  Ophthalmology: "Eyes",
  ENT: "Ear, nose and throat",
  Dermatology: "Skin",
  Dentistry: "Dentist",
  Urology: "Urologist",
  Nephrology: "Kidneys",
  Oncology: "Cancer care",
  "General surgery": "Surgeon",
  "Allergy & immunology": "Allergy",
  Other: "Another kind",
};

export function specialtyName(s: string | null | undefined) {
  return s ? OLD_SPECIALTIES[s] ?? s : null;
}

export function specialtyGroup(s: string | null | undefined) {
  const name = specialtyName(s);
  return SPECIALTY_GROUPS.find((g) => name && g.items.includes(name))?.group ?? "Other";
}

/** Mental health visits and papers stay off the doctor page unless someone adds them. */
export function isMentalHealth(specialty: string | null | undefined) {
  return specialtyGroup(specialty) === "Mind";
}

/** Each of these is shared only when its owner switches it on by name. A page or a link has no place for the ones marked "own". */
export const PRIVATE_PARTS = [
  { value: "private", label: "Other private things", sub: "What you marked as private", women: false },
  { value: "pregnancy", label: "Pregnancy", sub: "Weeks, due date and papers", women: true },
  { value: "after_birth", label: "After birth", sub: "What you marked as after birth", women: true },
  { value: "periods", label: "Periods", sub: "What you marked as periods", women: true },
  { value: "pcos", label: "PCOS", sub: "What you marked as PCOS", women: true },
  { value: "sexual_health", label: "Sexual health", sub: "What you marked as sexual health", women: false },
  { value: "mental_health", label: "Mental health", sub: "Visits and papers from a psychiatrist or psychologist", women: false },
  { value: "notes", label: "My notes", sub: "Medicines I took and what happened", women: false, own: true },
  { value: "pictures", label: "Health pictures", sub: "Pictures you added to your profile", women: false, own: true },
] as const satisfies { value: string; label: string; sub: string; women: boolean; own?: boolean }[];

/** The parts a paper, a medicine or a condition can be marked with. */
export const PAPER_PARTS = PRIVATE_PARTS.filter((p) => !("own" in p));

export const partLabel = (v: string) => PRIVATE_PARTS.find((p) => p.value === v)?.label ?? v;

/** Stays off the card, the page and links unless it is added by name. */
export const isPrivate = (r: { part?: string | null; specialty?: string | null }) => !!r.part || isMentalHealth(r.specialty);

export const SHARE_LEVELS = [
  { value: "card", label: "Emergency card", sub: "Allergies, medicines, conditions and who to call" },
  { value: "page", label: "My page", sub: "The page I make for doctors, and the card" },
  { value: "everything", label: "Everything", sub: "Except the private parts below" },
] as const;

export const levelLabel = (v: string) => SHARE_LEVELS.find((l) => l.value === v)?.label ?? "Nothing yet";

/** Papers on a page for one specialty. The database allows no more either. */
export const MAX_PICKED = 50;

/** What a link can show, and the names the database gives each part. */
export const LINK_SECTIONS = {
  summary: [
    { key: "care", label: "Allergies and medicines", sections: ["allergies", "medicines"] },
    { key: "conditions", label: "Conditions", sections: ["conditions"] },
    { key: "labs", label: "Lab tests", sections: ["labs"] },
    { key: "scans", label: "Scans", sections: ["scans"] },
    { key: "vaccinations", label: "Vaccinations", sections: ["vaccinations"] },
    { key: "visits", label: "Visits and operations", sections: ["visits", "operations"] },
  ],
  school: [
    { key: "allergies", label: "Allergies", sections: ["allergies"] },
    { key: "vaccinations", label: "Vaccinations", sections: ["vaccinations"] },
    { key: "medicines", label: "Daily medicines", sections: ["medicines"] },
    { key: "contact", label: "Who to call", sections: ["contact"] },
    { key: "support", label: "Support plan", sections: ["support"] },
  ],
} as const;

export const RECORD_TYPES = [
  { value: "lab", label: "Lab test", plural: "Lab tests" },
  { value: "imaging", label: "Scan", plural: "Scans" },
  { value: "prescription", label: "Prescription", plural: "Prescriptions" },
  { value: "vaccine", label: "Vaccination", plural: "Vaccinations" },
  { value: "visit", label: "Visit", plural: "Visits" },
  { value: "surgery", label: "Operation", plural: "Operations" },
  { value: "other", label: "Other paper", plural: "Other papers" },
] as const;

export function typeLabel(t: string | null | undefined) {
  return RECORD_TYPES.find((r) => r.value === t)?.label ?? "Other paper";
}

export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

// ---------- Dates ----------
// Dates are plain calendar days (YYYY-MM-DD), so everything is done in UTC and never shifts.

const DAY = 86400000;
const day = (iso: string) => new Date(iso.slice(0, 10) + "T00:00:00Z");

export const todayIso = () => new Date().toISOString().slice(0, 10);

export const daysFrom = (iso: string, days: number) => new Date(day(iso).getTime() + days * DAY).toISOString().slice(0, 10);

export function formatDate(iso: string | null | undefined, weekday = false) {
  if (!iso) return "No date";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC", ...(weekday ? { weekday: "long" as const } : {}),
  }).format(day(iso));
}

/** A clock time as the database keeps it, 09:30:00, without the seconds. */
export const clock = (t: string | null | undefined) => t?.slice(0, 5) ?? null;

const TRIMESTER_NAMES = ["First", "Second", "Third"] as const;

/** Completed weeks of pregnancy on a given day, counted back from the due date (40 weeks). */
export function pregnancyProgress(dueDate: string, onIso = todayIso()) {
  const daysLeft = Math.round((day(dueDate).getTime() - day(onIso).getTime()) / DAY);
  const week = Math.min(42, Math.max(0, Math.floor((280 - daysLeft) / 7)));
  const trimester = week < 14 ? 1 : week < 28 ? 2 : 3;
  return { week, trimester, daysLeft, trimesterName: TRIMESTER_NAMES[trimester - 1], weeksText: `${week} ${week === 1 ? "week" : "weeks"}` };
}

export function ageInYears(birth: string | null | undefined, onIso = todayIso()) {
  if (!birth) return null;
  const [by, bm, bd] = birth.slice(0, 10).split("-").map(Number);
  const [y, m, d] = onIso.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export function ageInMonths(birth: string, onIso = todayIso()) {
  const [by, bm, bd] = birth.slice(0, 10).split("-").map(Number);
  const [y, m, d] = onIso.split("-").map(Number);
  return Math.max(0, (y - by) * 12 + (m - bm) - (d < bd ? 1 : 0));
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** "8 months" under two, then "3 years". */
export function ageLabel(birth: string | null | undefined) {
  if (!birth) return null;
  const months = ageInMonths(birth);
  return months < 24 ? plural(months, "month") : plural(ageInYears(birth)!, "year");
}

/** "Maya, 3" or "Noor, 8 months" */
export function nameWithAge(name: string, birth: string | null | undefined) {
  if (!birth || ageInMonths(birth) < 1) return name;
  return `${name}, ${ageInMonths(birth) < 24 ? ageLabel(birth) : ageInYears(birth)}`;
}

export type Period = { started_on: string; ended_on: string | null; flow: string | null; pain: string | null };

export function periodText(d: Period) {
  const days = d.ended_on && Math.round((day(d.ended_on).getTime() - day(d.started_on).getTime()) / DAY) + 1;
  return [days ? plural(days, "day") : "No last day", d.flow && `${d.flow.toLowerCase()} flow`, d.pain && (d.pain === "None" ? "no pain" : `${d.pain.toLowerCase()} pain`)].filter(Boolean).join(", ");
}

// ---------- Visits being prepared ----------
// A planned visit is a visit record with a future date. The answers are kept in its notes.

const VISIT_PARTS = [
  ["reason", "Reason for this visit: "],
  ["sideEffect", "Side effect I noticed: "],
  ["question", "My question: "],
  ["missing", "Missing: "],
] as const;

export type VisitNotes = Record<(typeof VISIT_PARTS)[number][0], string>;

export function packVisitNotes(answers: Partial<Record<keyof VisitNotes, string | null>>) {
  return VISIT_PARTS.flatMap(([key, label]) => (answers[key] ? [label + answers[key]] : [])).join("\n\n") || null;
}

/** Notes written without these labels are read as the reason. */
export function readVisitNotes(notes: string | null | undefined): VisitNotes {
  const text = notes ?? "";
  const answers: VisitNotes = { reason: "", sideEffect: "", question: "", missing: "" };
  const found = VISIT_PARTS.flatMap(([key, label]) => {
    const at = text.startsWith(label) ? 0 : text.indexOf(`\n\n${label}`);
    return at < 0 ? [] : [{ key, at, from: at + label.length + (at ? 2 : 0) }];
  }).sort((a, b) => a.at - b.at);
  if (!found.length || found[0].at > 0) answers.reason = text.slice(0, found[0]?.at);
  found.forEach((f, i) => { answers[f.key] = text.slice(f.from, found[i + 1]?.at); });
  return answers;
}

export function isPlanned(r: { type: string | null; record_date: string | null }, today = todayIso()) {
  return r.type === "visit" && !!r.record_date && r.record_date >= today;
}
