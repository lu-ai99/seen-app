import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** What the database says about the signed-in person's plan. An empty limit means "no limit". */
export type MyPlan = {
  /** False until limits are switched on; then nothing is limited and every extra is open. */
  limits_on: boolean;
  plan: string; name: string;
  source: "store" | "admin" | "birth" | null; status: "active" | "cancelled" | "payment_problem" | null; active_until: string | null;
  ended: { plan: string; name: string; on: string } | null;
  max_people: number | null; max_papers: number | null; max_helpers: number | null; max_links: number | null;
  features: string[];
  people_used: number; helpers_used: number;
  people: { person_id: string; covered: boolean; papers: number; max_papers: number | null }[];
};

/** Empty when the plan could not be read. Screens then show no limit, and the database still decides. */
export const getPlan = cache(async (): Promise<MyPlan | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_plan");
  return error ? null : (data as MyPlan);
});

/** The plan when limits are on, so a screen can say what is full before someone fills in a form. */
export async function getLimits() {
  const plan = await getPlan();
  return plan?.limits_on ? plan : null;
}

const full = (used: number, max: number | null) => max !== null && used >= max;
export const peopleFull = (p: MyPlan) => full(p.people_used, p.max_people);
export const helpersFull = (p: MyPlan) => full(p.helpers_used, p.max_helpers);

const REFUSED: Record<string, string> = {
  people: "Your plan has no room for another person. Everyone you already added is still here.",
  person: "Your plan does not cover this person, so nothing new can be added. Everything already saved is still here.",
  papers: "Your plan has no room for another paper. Everything already saved is still here.",
  helpers: "Your plan has no room for another helper.",
  links: "Your plan has one doctor’s link at a time. Stop the one that is open, then make a new one.",
};

/** One plain line when the database refused something because of the plan; otherwise nothing. */
export function planRefusal(error: { code?: string; details?: string | null } | null) {
  return error?.code === "PT402" ? REFUSED[error.details ?? ""] ?? "Your plan has no room for this." : undefined;
}

export type Plan = {
  key: string; name: string; position: number; features: string[];
  max_people: number | null; max_papers: number | null; max_helpers: number | null; max_links: number | null;
};

/** Extras that are on or off in a plan. The keys match the database and the agreed plan list. */
export const EXTRAS: { key: string; label: string }[] = [
  { key: "forward_email", label: "Own email address for forwarding papers" },
  { key: "results_over_time", label: "Results over time" },
  { key: "travel_card", label: "Travel card in two languages" },
  { key: "vaccine_form", label: "Vaccination record for forms" },
  { key: "specialty_page", label: "Page for one specialty" },
  { key: "long_condition", label: "Long-term condition across doctors" },
  { key: "calendar_sync", label: "Visits matched with a calendar" },
  { key: "handover_18", label: "A child takes over at 18" },
  { key: "support_plan", label: "Support plan for a child" },
  { key: "reminders_others", label: "Reminders for people you look after" },
  { key: "family_activity", label: "Family activity alerts" },
  { key: "all_visits", label: "One list of everyone’s visits" },
];

const upTo = (n: number | null, one: string, many: string) => (n === null ? `Unlimited ${many}` : n === 0 ? `No ${many}` : n === 1 ? `1 ${one}` : `${n} ${many}`);

export function planLines(p: Plan) {
  return [
    p.max_people !== null && p.max_people > 1 ? `Up to ${p.max_people} people` : upTo(p.max_people, "person", "people"),
    upTo(p.max_papers, "paper", "papers") + (p.max_people === 1 || p.max_papers === null ? "" : " for each person"),
    p.max_links === 1 ? "1 doctor’s link at a time" : upTo(p.max_links, "doctor’s link", "doctor’s links"),
    ...(p.max_helpers === 0 ? [] : [upTo(p.max_helpers, "helper", "helpers")]),
  ];
}
