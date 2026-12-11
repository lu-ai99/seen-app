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
    specialty: str(formData, "specialty"),
    doctor_id: str(formData, "doctor_id"),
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

// ---------------- v0.2 actions ----------------

const list = (f: FormData, k: string) => f.getAll(k).map(String).map((v) => v.trim()).filter(Boolean);

export async function updateSettings(formData: FormData) {
  const { supabase, user } = await requireFamily();
  await supabase.from("profiles").upsert({
    user_id: user.id,
    display_name: str(formData, "display_name"),
    account_mode: str(formData, "account_mode") === "personal" ? "personal" : "family",
    modules: list(formData, "modules"),
    care_countries: (str(formData, "countries") ?? "").split(",").map((c) => c.trim()).filter(Boolean),
    updated_at: new Date().toISOString(),
  });
  revalidatePath("/app");
  redirect("/app/settings?saved=1");
}

export async function updateEmergency(formData: FormData) {
  const { supabase } = await requireFamily();
  const personId = str(formData, "person_id")!;
  await supabase.from("people").update({
    blood_type: str(formData, "blood_type"),
    emergency_contact_name: str(formData, "emergency_contact_name"),
    emergency_contact_phone: str(formData, "emergency_contact_phone"),
    emergency_notes: str(formData, "emergency_notes"),
    sex: str(formData, "sex"),
  }).eq("id", personId);
  revalidatePath(`/app/person/${personId}`);
  redirect(`/app/person/${personId}/emergency?saved=1`);
}

export async function createEmergencyLink(formData: FormData) {
  const { supabase, familyId, user } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const expires = new Date(Date.now() + 30 * 86400000).toISOString(); // 30 days
  const { data, error } = await supabase.from("share_links")
    .insert({ family_id: familyId, person_id: personId, created_by: user.id, kind: "emergency", expires_at: expires })
    .select("token").single();
  if (error) redirect(`/app/person/${personId}/emergency?error=${encodeURIComponent(error.message)}`);
  redirect(`/app/person/${personId}/emergency?token=${data.token}`);
}

export async function addDoctor(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  const name = str(formData, "name");
  if (!name) return;
  await supabase.from("doctors").insert({
    family_id: familyId, name, specialty: str(formData, "specialty"), clinic: str(formData, "clinic"),
    country: str(formData, "country"), phone: str(formData, "phone"),
  });
  revalidatePath("/app/doctors");
}

export async function deleteDoctor(formData: FormData) {
  const { supabase } = await requireFamily();
  await supabase.from("doctors").delete().eq("id", str(formData, "id")!);
  revalidatePath("/app/doctors");
}

export async function startPregnancy(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const due = str(formData, "due_date");
  if (!due) redirect(`/app/person/${personId}?error=Please+enter+a+due+date`);
  const { data, error } = await supabase.from("pregnancies")
    .insert({ family_id: familyId, person_id: personId, due_date: due }).select("id").single();
  if (error) redirect(`/app/person/${personId}?error=${encodeURIComponent(error.message)}`);
  redirect(`/app/person/${personId}/pregnancy?id=${data.id}`);
}

export async function addPregnancyRecord(formData: FormData) {
  const { supabase, familyId, user } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const pregnancyId = str(formData, "pregnancy_id")!;
  await supabase.from("records").insert({
    family_id: familyId, person_id: personId, pregnancy_id: pregnancyId,
    type: str(formData, "type") ?? "visit", title: str(formData, "title") ?? "Pregnancy record",
    record_date: str(formData, "record_date"), provider: str(formData, "provider"),
    notes: str(formData, "notes"), specialty: "Obstetrics & gynaecology", created_by: user.id,
  });
  revalidatePath(`/app/person/${personId}/pregnancy`);
}

export async function recordBirth(formData: FormData) {
  const { supabase, familyId, user } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const pregnancyId = str(formData, "pregnancy_id")!;
  const name = str(formData, "baby_name") ?? "Baby";
  const birthDate = str(formData, "birth_date");
  const { data: baby, error } = await supabase.from("people").insert({
    family_id: familyId, full_name: name, relationship: "Child", birth_date: birthDate,
    sex: str(formData, "sex"), home_country: str(formData, "country"),
  }).select("id").single();
  if (error) redirect(`/app/person/${personId}/pregnancy?id=${pregnancyId}&error=${encodeURIComponent(error.message)}`);
  await supabase.from("pregnancies").update({ status: "born", baby_person_id: baby.id }).eq("id", pregnancyId);
  const weight = str(formData, "birth_weight");
  if (birthDate && weight) {
    await supabase.from("growth_measurements").insert({
      family_id: familyId, person_id: baby.id, measured_on: birthDate, weight_kg: Number(weight),
      height_cm: str(formData, "birth_length") ? Number(str(formData, "birth_length")) : null, notes: "At birth",
    });
  }
  await supabase.from("records").insert({
    family_id: familyId, person_id: baby.id, type: "visit", title: "Birth", record_date: birthDate,
    provider: str(formData, "hospital"), notes: str(formData, "birth_notes"), specialty: "Neonatology", created_by: user.id,
  });
  redirect(`/app/person/${baby.id}?saved=1`);
}

export async function addGrowth(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  const personId = str(formData, "person_id")!;
  const on = str(formData, "measured_on");
  if (!on) return;
  const n = (k: string) => (str(formData, k) ? Number(str(formData, k)) : null);
  await supabase.from("growth_measurements").insert({
    family_id: familyId, person_id: personId, measured_on: on,
    weight_kg: n("weight_kg"), height_cm: n("height_cm"), head_cm: n("head_cm"),
  });
  revalidatePath(`/app/person/${personId}`);
}

export async function createInvite(formData: FormData) {
  const { supabase, familyId, user, isKeeper } = await requireFamily();
  if (!isKeeper) redirect("/app/family?error=Only+the+keeper+can+invite");
  const role = ["editor", "viewer"].includes(str(formData, "role") ?? "") ? str(formData, "role") : "viewer";
  const { data, error } = await supabase.from("invites")
    .insert({ family_id: familyId, role, label: str(formData, "label"), created_by: user.id })
    .select("token").single();
  if (error) redirect(`/app/family?error=${encodeURIComponent(error.message)}`);
  redirect(`/app/family?invite=${data.token}`);
}

export async function revokeInvite(formData: FormData) {
  const { supabase } = await requireFamily();
  await supabase.from("invites").update({ revoked: true }).eq("id", str(formData, "id")!);
  revalidatePath("/app/family");
}

export async function setNextKeeper(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  const { error } = await supabase.rpc("set_next_keeper", { fid: familyId, member: str(formData, "member")! });
  if (error) redirect(`/app/family?error=${encodeURIComponent(error.message)}`);
  redirect("/app/family?saved=1");
}

export async function transferKeeper(formData: FormData) {
  const { supabase, familyId } = await requireFamily();
  if (str(formData, "confirm") !== "on") redirect("/app/family?error=Please+tick+the+box+to+confirm");
  const { error } = await supabase.rpc("transfer_keeper", { fid: familyId, member: str(formData, "member")! });
  if (error) redirect(`/app/family?error=${encodeURIComponent(error.message)}`);
  redirect("/app/family?saved=1");
}
