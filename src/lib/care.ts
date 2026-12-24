import type { RecordRowData } from "@/components/ui";

// The parts of a record that are short lists under headings. The area names are kept in the database
// and the phone app uses the same words, so never rename one here alone.

export type Area = {
  name: string; label?: string; hint?: string;
  /** What the two boxes ask. */
  ask: string; more?: string; example?: string;
  /** Papers and medicines marked with this part show here too. */
  types?: RecordRowData["type"][]; medicines?: boolean;
};
export type CarePart = "after_birth" | "pcos" | "sexual_health" | "food" | "support";

export const CARE: Record<CarePart, { own: boolean; areas: Area[]; first: string }> = {
  after_birth: { own: true, first: "Check-ups", areas: [
    { name: "Check-ups", hint: "Yours, not the baby’s.", ask: "Which check-up?", example: "For example, first check-up", types: ["visit", "lab", "imaging", "prescription", "surgery", "vaccine", "other"] },
    { name: "Recovery", hint: "Written by you.", ask: "What do you want to write down?", example: "For example, stitches", more: "How is it?" },
    { name: "Feeding", hint: "What the baby eats is in the baby’s record.", ask: "What do you want to write down?", example: "For example, how it feels", more: "How is it?" },
    { name: "Mood", hint: "Only you can see this, unless you share it.", ask: "How are you today?" },
  ] },
  pcos: { own: true, first: "Hormone tests", areas: [
    { name: "Hormone tests", hint: "Copied from the paper. SEEN does not say what a result means.", ask: "Which test?", example: "For example, testosterone", more: "The number and unit, exactly as printed", types: ["lab"] },
    { name: "Scans", hint: "The report is in its original words.", ask: "Which scan?", example: "For example, ultrasound", more: "What the report says", types: ["imaging"] },
    { name: "Medicines", hint: "Choose PCOS when you add a medicine or a prescription to see it here.", ask: "Which medicine?", more: "As printed on the box", types: ["prescription"], medicines: true },
    { name: "Symptoms", hint: "Written by you.", ask: "What did you notice?", example: "For example, late period", more: "In your own words", types: ["visit", "surgery", "vaccine", "other"] },
  ] },
  sexual_health: { own: true, first: "Tests", areas: [
    { name: "Tests", hint: "Copied from the paper.", ask: "Which test?", example: "For example, smear test", more: "What the paper says", types: ["lab", "imaging", "vaccine", "surgery", "other"] },
    { name: "Contraception", hint: "Add this only if you want to.", ask: "What do you use?", more: "Anything to remember", types: ["prescription"], medicines: true },
    { name: "Visits", ask: "Which visit?", example: "For example, gynaecologist", more: "Anything to remember", types: ["visit"] },
  ] },
  food: { own: false, first: "Reactions", areas: [
    { name: "Feeding", ask: "What do they eat or drink?", example: "For example, cow’s milk", more: "Anything to remember" },
    { name: "Reactions", hint: "SEEN does not say what caused it. Trouble breathing or a swollen face? Get emergency help now.", ask: "Which food?", example: "For example, peanut", more: "What happened, and for how long?" },
    { name: "Foods to avoid", ask: "Which food?", more: "Who said so?", example: "For example, honey" },
  ] },
  support: { own: false, first: "Helps", areas: [
    { name: "Helps", label: "What helps", hint: "In your own words, for anyone looking after them.", ask: "What helps on a hard day?", example: "For example, a quiet room" },
    { name: "Avoid", label: "What to avoid", ask: "What makes it worse?", example: "For example, loud voices" },
    { name: "Then", label: "And then", ask: "What should someone do next?", example: "For example, wait ten minutes" },
    { name: "Goals", hint: "Add the original paper to the history too.", ask: "What is the goal?", example: "For example, ask for a break with a card", more: "Who wrote it?" },
    { name: "Therapies", ask: "Which therapy?", example: "For example, speech therapy", more: "When and where?" },
    { name: "Assessments", hint: "SEEN keeps the report. It does not explain a diagnosis.", ask: "Which assessment?", example: "For example, hearing", more: "Who did it?" },
    { name: "Equipment", ask: "What do they use?", example: "For example, headphones", more: "Where is it kept?" },
  ] },
};

export const areaLabel = (part: CarePart, name: string) => CARE[part].areas.find((a) => a.name === name)?.label ?? name;
export const isCarePart = (p: string): p is CarePart => Object.hasOwn(CARE, p);
export const MOODS = ["Good", "Up and down", "Hard"];

export const NOTE_KINDS = {
  adult: ["How I feel", "At a visit", "Fell or got hurt", "Something else"],
  child: ["Fever", "Fell or got hurt", "Rash", "Was sick", "Ate something new", "Something else"],
};

export type SupportEntry = { area: string; title: string; detail: string | null; entry_date?: string | null };

/** The saved plan as one block of text, in the order of the headings, for a school page. */
export function supportText(entries: SupportEntry[]) {
  return CARE.support.areas.flatMap((a) => {
    const of = entries.filter((e) => e.area === a.name);
    return of.length ? [`${a.label ?? a.name}: ${of.map((e) => e.title + (e.detail ? ` (${e.detail})` : "")).join(". ")}`] : [];
  }).join("\n");
}
