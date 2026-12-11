export const SPECIALTY_GROUPS: { group: string; items: string[] }[] = [
  { group: "General", items: ["Family medicine / GP", "Internal medicine"] },
  { group: "Women and children", items: ["Obstetrics & gynaecology", "Paediatrics", "Neonatology"] },
  { group: "Heart and lungs", items: ["Cardiology", "Pulmonology"] },
  { group: "Hormones and digestion", items: ["Endocrinology", "Gastroenterology"] },
  { group: "Bones and movement", items: ["Orthopaedics", "Physiotherapy", "Rheumatology"] },
  { group: "Brain and mind", items: ["Neurology", "Psychiatry / psychology"] },
  { group: "Senses and skin", items: ["Ophthalmology", "ENT", "Dermatology", "Dentistry"] },
  { group: "Other", items: ["Urology", "Nephrology", "Oncology", "General surgery", "Allergy & immunology", "Other"] },
];
export const SPECIALTIES = SPECIALTY_GROUPS.flatMap((g) => g.items);

export const MODULES = [
  { value: "pregnancy", label: "I'm pregnant", emoji: "🤰", hint: "Week by week, scans and tests by trimester" },
  { value: "baby", label: "I have a baby or young child", emoji: "👶", hint: "Growth, vaccines, check-ups" },
  { value: "travel", label: "I travel or live abroad", emoji: "✈️", hint: "Travel card, records by country" },
  { value: "chronic", label: "I manage a long-term condition", emoji: "💊", hint: "History across doctors" },
  { value: "parent", label: "I care for an ageing parent", emoji: "🤲", hint: "Their records, shared with siblings" },
] as const;

export const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

/** Pregnancy week (1–42) and trimester from a due date. */
export function pregnancyProgress(dueDate: string, today = new Date()) {
  const due = new Date(dueDate + "T00:00:00");
  const daysLeft = Math.round((due.getTime() - today.getTime()) / 86400000);
  const week = Math.min(42, Math.max(1, 40 - Math.floor(daysLeft / 7)));
  const trimester = week <= 13 ? 1 : week <= 27 ? 2 : 3;
  return { week, trimester, daysLeft };
}

export function trimesterOf(recordDate: string | null, dueDate: string) {
  if (!recordDate) return null;
  return pregnancyProgress(dueDate, new Date(recordDate + "T00:00:00")).trimester;
}

export function ageInYears(birth: string | null) {
  if (!birth) return null;
  const b = new Date(birth + "T00:00:00");
  const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
}

export function ageLabel(birth: string | null) {
  if (!birth) return null;
  const b = new Date(birth + "T00:00:00");
  const months = Math.floor((Date.now() - b.getTime()) / (30.44 * 86400000));
  if (months < 24) return `${Math.max(0, months)} months`;
  return `${ageInYears(birth)} years`;
}
