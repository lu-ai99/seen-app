"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireFamily } from "@/lib/family";

const str = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v.length ? v : null;
};

export async function addPerson(formData: FormData) {
  const { supabase, familyId, canEdit } = await requireFamily();
  if (!canEdit) return;
  const full_name = str(formData, "full_name");
  if (!full_name) return;
  await supabase.from("people").insert({
    family_id: familyId,
    full_name,
    relationship: str(formData, "relationship"),
    birth_date: str(formData, "birth_date"),
    home_country: str(formData, "home_country"),
  });
  revalidatePath("/app");
}

export async function addRecord(formData: FormData) {
  const { supabase, familyId, canEdit, user } = await requireFamily();
  const personId = str(formData, "person_id")!;
  if (!canEdit) redirect(`/app/person/${personId}`);

  let file_path: string | null = null;
  const file = formData.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > 10 * 1024 * 1024) redirect(`/app/person/${personId}?error=File+is+larger+than+10+MB`);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    file_path = `${familyId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from("records").upload(file_path, file, { contentType: file.type });
    if (error) redirect(`/app/person/${personId}?error=${encodeURIComponent("Upload failed: " + error.message)}`);
  }

  const { error } = await supabase.from("records").insert({
    family_id: familyId,
    person_id: personId,
    type: str(formData, "type") ?? "other",
    title: str(formData, "title") ?? "Record",
    record_date: str(formData, "record_date"),
    country: str(formData, "country"),
    provider: str(formData, "provider"),
    original_language: str(formData, "original_language"),
    notes: str(formData, "notes"),
    file_path,
    created_by: user.id,
  });
  if (error) redirect(`/app/person/${personId}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/app/person/${personId}`);
  redirect(`/app/person/${personId}?saved=1`);
}

export async function deleteRecord(formData: FormData) {
  const { supabase } = await requireFamily();
  const id = str(formData, "id")!;
  const personId = str(formData, "person_id")!;
  const { data: rec } = await supabase.from("records").select("file_path").eq("id", id).maybeSingle();
  if (rec?.file_path) await supabase.storage.from("records").remove([rec.file_path]);
  await supabase.from("records").delete().eq("id", id);
  revalidatePath(`/app/person/${personId}`);
}

export async function addMedication(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const local_name = str(formData, "local_name");
  if (!local_name) return;
  await supabase.from("medications").insert({
    family_id: familyId, person_id: personId, local_name,
    country: str(formData, "country"), generic_name: str(formData, "generic_name"), strength: str(formData, "strength"),
  });
  revalidatePath(`/app/person/${personId}`);
}

export async function addCondition(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const name = str(formData, "name");
  if (!name) return;
  await supabase.from("conditions").insert({ family_id: familyId, person_id: personId, name, since: str(formData, "since") });
  revalidatePath(`/app/person/${personId}`);
}

export async function addAllergy(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const substance = str(formData, "substance");
  if (!substance) return;
  await supabase.from("allergies").insert({ family_id: familyId, person_id: personId, substance, reaction: str(formData, "reaction") });
  revalidatePath(`/app/person/${personId}`);
}

export async function removeItem(formData: FormData) {
  const { supabase } = await requireFamily();
  const table = str(formData, "table");
  const id = str(formData, "id");
  const personId = str(formData, "person_id")!;
  if (!id || !["medications", "conditions", "allergies"].includes(table ?? "")) return;
  await supabase.from(table!).delete().eq("id", id);
  revalidatePath(`/app/person/${personId}`);
}

export async function createShareLink(formData: FormData) {
  const { supabase, familyId, user } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const { data, error } = await supabase.from("share_links")
    .insert({ family_id: familyId, person_id: personId, created_by: user.id }).select("token").single();
  if (error) redirect(`/app/person/${personId}/summary?error=${encodeURIComponent(error.message)}`);
  redirect(`/app/person/${personId}/summary?token=${data.token}`);
}

export async function revokeShareLink(formData: FormData) {
  const { supabase } = await requireFamily();
  const id = str(formData, "id")!;
  await supabase.from("share_links").update({ revoked: true }).eq("id", id);
  revalidatePath("/app/family");
}
