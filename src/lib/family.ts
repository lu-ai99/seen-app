import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ageInYears } from "@/lib/constants";
import { firstName } from "@/lib/names";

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
  /** The other family this person belongs to; empty for my own family. */
  from: string | null;
};

export type AccessRow = { person_id: string; user_id: string; level: Person["access"]; parts: string[] };

export type Family = { id: string; name: string; role: "keeper" | "editor" | "viewer"; /** Can add a child or invite someone. */ canAdd: boolean };

/**
 * Signed-in user + every family they belong to. Redirects to onboarding if needed.
 * There is no "current family": a row about a person is always saved in that person's own family (Person.family_id).
 * `home` is only for what is about nobody yet: a new child, a new doctor.
 */
export const requireFamily = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: consent }, { data: memberships, error }, { data: profile }] = await Promise.all([
    supabase.from("consents").select("version").eq("user_id", user.id).eq("version", CONSENT_VERSION).maybeSingle(),
    supabase.from("family_memberships").select("family_id, role, families(name)").eq("user_id", user.id).order("created_at").order("family_id"),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);
  // A failed read must not look like a brand new account
  if (error) throw new Error("Could not load your family");
  if (!consent || !memberships?.length) redirect("/onboarding");

  const families = memberships.map((m): Family => ({
    id: m.family_id, name: (m.families as unknown as { name: string } | null)?.name ?? "My family", role: m.role, canAdd: m.role === "keeper" || m.role === "editor",
  }));
  // The family I keep, else the first one I can add to. The database chooses the same way.
  const home = families.find((f) => f.role === "keeper") ?? families.find((f) => f.canAdd) ?? families[0];
  return {
    supabase,
    user,
    families,
    home,
    /** Can add a child. Who may change a record is decided person by person, see Person.canEdit. */
    canAdd: home.canAdd,
    /** Can invite someone to the family of this person. */
    canInviteFor: (p: Person | null | undefined) => !!p && families.some((f) => f.id === p.family_id && f.canAdd),
    displayName: (profile?.display_name as string | null) ?? null,
  };
});

/** Someone's own record is labelled "Me", which is only right for that person. */
export const saysMe = (p: Person) => p.is_self || /^me\b/i.test(p.relationship ?? "");

export const getPeople = cache(async () => {
  const { supabase, families, home, user } = await requireFamily();
  const [{ data, error }, access] = await Promise.all([
    supabase.from("people").select("*").in("family_id", families.map((f) => f.id)).order("created_at"),
    supabase.from("person_access").select("person_id, user_id, level, parts").eq("user_id", user.id),
  ]);
  if (error || access.error) throw new Error("Could not load the people in your family");
  const mine = new Map((access.data as AccessRow[]).map((a) => [a.person_id, a]));
  const people = (data ?? []).map((p) => {
    const level = p.owner_user_id === user.id ? "owner" : mine.get(p.id)?.level ?? "card";
    const canEdit = level === "owner" || level === "manager";
    const seesHistory = canEdit || level === "everything" || level === "helper" || !!mine.get(p.id)?.parts.length;
    const from = p.family_id === home.id || level === "owner" ? null : families.find((f) => f.id === p.family_id)?.name ?? null;
    return { ...p, access: level, canEdit, seesHistory, from } as Person;
  });
  const me = people.find((p) => p.access === "owner") ?? null;
  const others = people.filter((p) => p.id !== me?.id);
  return { people, me, others, children: others.filter(isChild) };
});

/** Loads one person of my families, or shows "not found". */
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

/** A name in a list to choose from. Two families can each have a Maya. */
export const pickName = (p: Person, me: Person | null) => (p.id === me?.id ? "Me" : p.from ? `${p.full_name} (${p.from})` : p.full_name);

/** A first name for a short line, such as a medicine to take now, where two Mayas must not be mixed up. */
export const shortName = (p: Person | undefined) => (p ? firstName(p.full_name) + (p.from ? ` (${p.from})` : "") : "");

/** Where a person's own screen lives. */
export const personHref = (p: Person, me: Person | null) => (p.id === me?.id ? "/app/me" : `/app/person/${p.id}`);

export async function siteOrigin() {
  const h = await headers();
  return process.env.NEXT_PUBLIC_SITE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

/** A person's photo sits in the family's private storage, seen only by those who can open that person. */
export async function photoUrl(personId: string, seconds = 600) {
  const { supabase } = await requireFamily();
  const person = (await getPeople()).people.find((p) => p.id === personId);
  if (!person) return null;
  const folder = `${person.family_id}/photos/${personId}`;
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

export type Member = { user_id: string; display_name: string | null; email: string; role: string; /** The families we are both in. */ families: string[] };

/** The other people in my families, and who can open the records I look after. */
export const getSharing = cache(async () => {
  const { supabase, families, user } = await requireFamily();
  const [members, access] = await Promise.all([
    Promise.all(families.map((f) => supabase.rpc("family_member_names", { fid: f.id }))),
    supabase.from("person_access").select("person_id, user_id, level, parts").order("created_at"),
  ]);
  if (members.some((m) => m.error) || access.error) throw new Error("Could not load who can see this");
  const met = new Map<string, Member>();
  members.forEach(({ data }, i) => {
    for (const m of (data ?? []) as Omit<Member, "families">[]) {
      if (m.user_id !== user.id) met.set(m.user_id, { ...m, families: [...(met.get(m.user_id)?.families ?? []), families[i].id] });
    }
  });
  const others = [...met.values()];
  return {
    others,
    /** Who can be given access to this person: only members of the family that person belongs to. */
    othersFor: (p: Person) => others.filter((m) => m.families.includes(p.family_id)),
    access: access.data as AccessRow[],
    nameOf: (id: string) => { const m = others.find((o) => o.user_id === id); return id === user.id ? "You" : m?.display_name || m?.email || "Someone in your family"; },
  };
});
