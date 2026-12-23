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
};

/** Signed-in user + their family membership. Redirects to onboarding if needed. */
export const requireFamily = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: consent }, { data: membership, error }, { data: profile }] = await Promise.all([
    supabase.from("consents").select("version").eq("user_id", user.id).eq("version", CONSENT_VERSION).maybeSingle(),
    supabase.from("family_memberships").select("family_id, role, families(name, created_by)").eq("user_id", user.id).limit(1).maybeSingle(),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);
  // A failed read must not look like a brand new account
  if (error) throw new Error("Could not load your family");
  if (!consent || !membership) redirect("/onboarding");

  const family = membership.families as unknown as { name: string; created_by: string } | null;
  return {
    supabase,
    user,
    familyId: membership.family_id as string,
    familyName: family?.name ?? "My family",
    /** The "me" record belongs to whoever set the family up, never to someone who was invited. */
    ownsSelfRecord: family?.created_by === user.id,
    canEdit: membership.role === "keeper" || membership.role === "editor",
    isKeeper: membership.role === "keeper",
    displayName: (profile?.display_name as string | null) ?? null,
  };
});

/** Someone's own record is labelled "Me", which is only right for that person. */
export const saysMe = (p: Person) => p.is_self || /^me\b/i.test(p.relationship ?? "");

export const getPeople = cache(async () => {
  const { supabase, familyId, ownsSelfRecord } = await requireFamily();
  const { data, error } = await supabase.from("people").select("*").eq("family_id", familyId).order("created_at");
  if (error) throw new Error("Could not load the people in your family");
  const people = (data ?? []) as Person[];
  const me = ownsSelfRecord ? people.find(saysMe) ?? null : null;
  const others = people.filter((p) => p.id !== me?.id);
  return { people, me, others, children: others.filter(isChild) };
});

/** Loads one person of this family, or shows "not found". */
export async function getPerson(id: string) {
  const { people, me } = await getPeople();
  const person = people.find((p) => p.id === id);
  if (!person) notFound();
  return { person, isMe: person.id === me?.id };
}

/** The person a screen is about: the one asked for, else me, else the first in the family. */
export async function pickPerson(id?: string) {
  const { people, me } = await getPeople();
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

/** A person's photo sits in the family's private storage, so the family can see it and nobody else. */
export async function photoUrl(personId: string, seconds = 600) {
  const { supabase, familyId } = await requireFamily();
  const folder = `${familyId}/photos/${personId}`;
  const bucket = supabase.storage.from("records");
  const { data } = await bucket.list(folder, { limit: 1, sortBy: { column: "created_at", order: "desc" } });
  if (!data?.length) return null;
  return (await bucket.createSignedUrl(`${folder}/${data[0].name}`, seconds)).data?.signedUrl ?? null;
}
