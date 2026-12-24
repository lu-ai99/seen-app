import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ageInYears } from "@/lib/constants";

export const CONSENT_VERSION = "2026-12-v1";

export type Person = {
  id: string; family_id: string; full_name: string; relationship: string | null; birth_date: string | null;
  home_country: string | null; is_self: boolean; sex: "female" | "male" | null; blood_type: string | null;
  emergency_contact_name: string | null; emergency_contact_phone: string | null; emergency_notes: string | null;
  /** The adult whose own record this is; empty for a child or someone cared for. */
  owner_user_id: string | null;
  /** What the signed-in person may open. The database decides; this only keeps the screens in step with it. */
  access: "owner" | "manager" | "helper" | "everything" | "page" | "card";
  canEdit: boolean;
  /** Can open the list of papers, not only the card or the page. */
  seesHistory: boolean;
};

export type AccessRow = { person_id: string; user_id: string; level: Person["access"]; parts: string[] };

/** Signed-in user + their family membership. Redirects to onboarding if needed. */
export const requireFamily = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: consent }, { data: membership, error }, { data: profile }] = await Promise.all([
    supabase.from("consents").select("version").eq("user_id", user.id).eq("version", CONSENT_VERSION).maybeSingle(),
    supabase.from("family_memberships").select("family_id, role, families(name)").eq("user_id", user.id).limit(1).maybeSingle(),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);
  // A failed read must not look like a brand new account
  if (error) throw new Error("Could not load your family");
  if (!consent || !membership) redirect("/onboarding");

  const family = membership.families as unknown as { name: string } | null;
  return {
    supabase,
    user,
    familyId: membership.family_id as string,
    familyName: family?.name ?? "My family",
    /** Can add a child or invite someone. Who may change a record is decided person by person, see Person.canEdit. */
    canAdd: membership.role === "keeper" || membership.role === "editor",
    isKeeper: membership.role === "keeper",
    displayName: (profile?.display_name as string | null) ?? null,
  };
});

/** Someone's own record is labelled "Me", which is only right for that person. */
export const saysMe = (p: Person) => p.is_self || /^me\b/i.test(p.relationship ?? "");

export const getPeople = cache(async () => {
  const { supabase, familyId, user } = await requireFamily();
  const [{ data, error }, access] = await Promise.all([
    supabase.from("people").select("*").eq("family_id", familyId).order("created_at"),
    supabase.from("person_access").select("person_id, user_id, level, parts").eq("user_id", user.id),
  ]);
  if (error || access.error) throw new Error("Could not load the people in your family");
  const mine = new Map((access.data as AccessRow[]).map((a) => [a.person_id, a]));
  const people = (data ?? []).map((p) => {
    const level = p.owner_user_id === user.id ? "owner" : mine.get(p.id)?.level ?? "card";
    const canEdit = level === "owner" || level === "manager";
    const seesHistory = canEdit || level === "everything" || level === "helper" || !!mine.get(p.id)?.parts.length;
    return { ...p, access: level, canEdit, seesHistory } as Person;
  });
  const me = people.find((p) => p.access === "owner") ?? null;
  const others = people.filter((p) => p.id !== me?.id);
  return { people, me, others, children: others.filter(isChild) };
});

/** Loads one person of this family, or shows "not found". */
export async function getPerson(id: string) {
  const { people, me } = await getPeople();
  const person = people.find((p) => p.id === id);
  if (!person) notFound();
  return { person, isMe: person.id === me?.id, canEdit: person.canEdit };
}

/** The person a screen is about: the one asked for, else me, else the first one it can be about. */
export async function pickPerson(id: string | undefined, allowed: (p: Person) => boolean) {
  const { people: all, me } = await getPeople();
  const people = all.filter(allowed);
  const person = (id && people.find((p) => p.id === id)) || me || people[0] || null;
  return { person, people, me, isMe: !!person && person.id === me?.id };
}

export function isChild(p: Person) {
  const age = ageInYears(p.birth_date);
  if (age !== null) return age < 18;
  return /\b(child|son|daughter|baby)\b/i.test(p.relationship ?? "");
}

export function isParent(p: Person) {
  return /\b(mother|father|parent|mum|mom|dad)\b/i.test(p.relationship ?? "");
}

/** Where a person's own screen lives. */
export const personHref = (p: Person, me: Person | null) => (p.id === me?.id ? "/app/me" : `/app/person/${p.id}`);

export async function siteOrigin() {
  const h = await headers();
  return process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

/** A person's photo sits in the family's private storage, seen only by those who can open that person. */
export async function photoUrl(personId: string, seconds = 600) {
  const { supabase, familyId } = await requireFamily();
  const folder = `${familyId}/photos/${personId}`;
  const bucket = supabase.storage.from("records");
  const { data } = await bucket.list(folder, { limit: 1, sortBy: { column: "created_at", order: "desc" } });
  if (!data?.length) return null;
  return (await bucket.createSignedUrl(`${folder}/${data[0].name}`, seconds)).data?.signedUrl ?? null;
}

/** The women's health parts this person switched on. Nobody else can read this. */
export const womenParts = cache(async () => {
  const { supabase, user } = await requireFamily();
  const { data, error } = await supabase.from("profiles").select("women_parts").eq("user_id", user.id).maybeSingle();
  if (error) throw new Error("Could not load your choices");
  return (data?.women_parts ?? []) as string[];
});

/** Switches one on, for example when a due date is added. */
export async function switchOnWomenPart(part: string) {
  const { supabase, user } = await requireFamily();
  const on = await womenParts();
  if (!on.includes(part)) await supabase.from("profiles").upsert({ user_id: user.id, women_parts: [...on, part] });
}

export type Member = { user_id: string; display_name: string | null; email: string; role: string };

/** The other people in this family, and who can open the records I look after. */
export const getSharing = cache(async () => {
  const { supabase, familyId, user } = await requireFamily();
  const [members, access] = await Promise.all([
    supabase.rpc("family_member_names", { fid: familyId }),
    supabase.from("person_access").select("person_id, user_id, level, parts").order("created_at"),
  ]);
  if (members.error || access.error) throw new Error("Could not load who can see this");
  const others = ((members.data ?? []) as Member[]).filter((m) => m.user_id !== user.id);
  return {
    others,
    access: access.data as AccessRow[],
    nameOf: (id: string) => { const m = others.find((o) => o.user_id === id); return id === user.id ? "You" : m?.display_name || m?.email || "Someone in your family"; },
  };
});
