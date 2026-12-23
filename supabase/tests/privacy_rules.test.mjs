// Checks the privacy rules in 0004 through the real API and file storage, with made-up people.
// Needs a LOCAL Supabase with 0001 to 0004 applied:
//   API=http://127.0.0.1:54321 ANON=... SERVICE=... node supabase/tests/privacy_rules.test.mjs
import { createRequire } from "node:module";
const { createClient } = createRequire(process.cwd() + "/")("@supabase/supabase-js");
const { API, ANON, SERVICE } = process.env;
if (!/127\.0\.0\.1|localhost/.test(API ?? "")) throw new Error("Only for a local test copy");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const god = createClient(API, SERVICE, opts), nobody = createClient(API, ANON, opts);
let right = 0, wrong = 0;
const ok = (what, yes, saw) => { if (yes) { right++; if (process.env.SHOW) console.log("right ", what); } else { wrong++; console.log("WRONG ", what, JSON.stringify(saw)); } };
const run = Date.now(), day = (n) => new Date(Date.now() + n * 864e5).toISOString();
async function join(name) {
  const email = `${name}-${run}@example.com`, password = "made-up-password-1";
  const { data, error } = await god.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient(API, ANON, opts);
  const s = await c.auth.signInWithPassword({ email, password }); if (s.error) throw s.error;
  return Object.assign(c, { uid: data.user.id });
}
const [lina, karim, rosa, sara, omar] = await Promise.all(["lina", "karim", "rosa", "sara", "omar"].map(join));
const must = async (q) => { const { data, error } = await q; if (error) throw Error(error.message); return data; };
const refused = async (what, q) => { const { data, error } = await q; ok(what, !!error || (Array.isArray(data) && !data.length), data); };
const rows = async (c, t, person, cols = "*") => must(c.from(t).select(cols).eq("person_id", person));
const titles = async (c, person) => (await rows(c, "records", person, "title")).map((r) => r.title).sort().join();

// ---- Lina's family, made the way the app makes it today ----
const fam = await must(lina.rpc("create_family", { family_name: "Lina’s family" }));
const saraFam = await must(sara.rpc("create_family", { family_name: "Sara’s family" }));
const add = (c, family_id, full_name, more = {}) => must(c.from("people").insert({ family_id, full_name, ...more }).select("id").single()).then((p) => p.id);
const me = await add(lina, fam, "Lina", { relationship: "Me", is_self: true });
const maya = await add(lina, fam, "Maya", { relationship: "Child", birth_date: "2023-09-01" });
const adam = await add(lina, fam, "Adam", { relationship: "Child", birth_date: "2020-09-01" });
const huda = await add(lina, fam, "Huda", { relationship: "Parent" });
const saraMe = await add(sara, saraFam, "Sara", { relationship: "Me", is_self: true });
ok("adding people works as in the app", me && maya && adam && huda);
await refused("a second own record is refused", lina.from("people").insert({ family_id: fam, full_name: "Again", is_self: true }));
const mind = await must(lina.from("doctors").insert({ family_id: fam, name: "Dr Mind", specialty: "Psychiatrist" }).select("id").single());
const gp = await must(lina.from("doctors").insert({ family_id: fam, name: "Dr One", specialty: "Family doctor" }).select("id").single());
const preg = await must(lina.from("pregnancies").insert({ family_id: fam, person_id: me, due_date: "2027-06-22" }).select("id").single());
const paper = async (c, family, name = "a.png") => { const path = `${family}/${crypto.randomUUID()}-${name}`; const { error } = await c.storage.from("records").upload(path, new Blob(["made up"], { type: "image/png" }), { contentType: "image/png" }); return error ? null : path; };
const opens = async (c, path) => { const { data } = await c.storage.from("records").download(path); return !!data; };
const p1 = await paper(lina, fam), p2 = await paper(lina, fam), p3 = await paper(lina, fam);
ok("the uploader can open a paper before it is on a record", await opens(lina, p1));
const rec = (c, person_id, title, more = {}) => c.from("records").insert({ family_id: fam, person_id, title, type: "lab", ...more }).select("id").single();
const blood = await must(rec(lina, me, "Blood", { file_path: p1, doctor_id: gp.id, notes: "Ferritin 9" }));
await must(rec(lina, me, "Therapy", { file_path: p2, type: "visit", specialty: "Psychiatrist", doctor_id: mind.id }));
await must(rec(lina, me, "Therapy without a kind", { type: "visit", doctor_id: mind.id }));
await must(rec(lina, me, "Scan", { type: "imaging", pregnancy_id: preg.id }));
await must(rec(lina, me, "STI test", { part: "sexual_health" }));
await must(rec(lina, me, "Therapy in pregnancy", { type: "visit", pregnancy_id: preg.id, specialty: "Psychologist" }));
await must(rec(lina, maya, "MMR", { type: "vaccine", file_path: p3 }));
await must(rec(lina, maya, "Child psychologist", { type: "visit", specialty: "Psychologist" }));
await must(rec(lina, adam, "Adam blood"));
for (const [t, r] of [["allergies", { substance: "Penicillin" }], ["medications", { local_name: "Iron" }], ["medications", { local_name: "Old pill", is_current: false }], ["medications", { local_name: "Mind pill", part: "mental_health" }], ["conditions", { name: "Low iron" }], ["conditions", { name: "Low mood", part: "mental_health" }], ["growth_measurements", { measured_on: "2026-12-01", weight_kg: 60 }]])
  await must(lina.from(t).insert({ family_id: fam, person_id: me, ...r }));
ok("Lina sees all of her own record", (await rows(lina, "records", me)).length === 6);

// ---- A stranger, and no account ----
const tables = ["people", "records", "medications", "conditions", "allergies", "doctors", "pregnancies", "growth_measurements", "share_links", "invites", "family_memberships", "person_access", "families"];
for (const t of tables) { const { data } = await nobody.from(t).select("*"); ok(`no account: ${t} is closed`, !data?.length, data); }
for (const t of tables.filter((t) => !["family_memberships", "families"].includes(t))) { const { data } = await sara.from(t).select("*"); ok(`a stranger sees nothing of Lina in ${t}`, !(data ?? []).some((r) => r.family_id === fam || r.person_id === me || r.id === me), data); }
await refused("a stranger cannot add to her record", rec(sara, me, "Fake"));
await refused("a stranger cannot change her", sara.from("people").update({ full_name: "x" }).eq("id", me).select());
await refused("a stranger cannot delete her", sara.from("people").delete().eq("id", me).select());
await refused("a stranger cannot open a paper", (async () => ({ data: (await opens(sara, p1)) ? [1] : [] }))());
await refused("nobody can give themselves access", sara.from("person_access").insert({ person_id: me, user_id: sara.uid, level: "everything" }).select());
await refused("nobody can join a family by writing it in", sara.from("family_memberships").insert({ family_id: fam, user_id: sara.uid, role: "keeper" }).select());
await refused("a stranger cannot invite", sara.from("invites").insert({ family_id: fam, created_by: sara.uid }).select());
await refused("a stranger cannot read her page", sara.rpc("get_person_page", { pid: me }).then(({ data, error }) => ({ data: data ? [data] : [], error })));
for (const [fn, args] of [["page_for", { pid: me, sections: ["labs"], parts: [] }], ["can_edit_person", { pid: me }]]) await refused(`inside tool ${fn} is closed`, sara.rpc(fn, args));

// ---- Known fix 1: rows pointing into another family ----
for (const [t, r] of [["records", { title: "x" }], ["allergies", { substance: "x" }], ["medications", { local_name: "x" }], ["conditions", { name: "x" }], ["pregnancies", { due_date: "2027-01-01" }], ["growth_measurements", { measured_on: "2026-01-01" }]])
  await refused(`fix 1: ${t} cannot point at a person in another family`, sara.from(t).insert({ family_id: saraFam, person_id: me, ...r }).select());
await refused("fix 1: a link cannot point at a person in another family", sara.from("share_links").insert({ family_id: saraFam, person_id: me, created_by: sara.uid, expires_at: day(1) }).select());
await refused("fix 1: even her own row must keep the right family", lina.from("allergies").insert({ family_id: saraFam, person_id: me, substance: "x" }).select());
await refused("fix 1: a record cannot use another family's doctor", sara.from("records").insert({ family_id: saraFam, person_id: saraMe, title: "x", doctor_id: gp.id }).select());
await refused("fix 1: a record cannot use another person's pregnancy", rec(lina, maya, "x", { pregnancy_id: preg.id }));
await refused("a person cannot be moved to another family", lina.from("people").update({ family_id: saraFam }).eq("id", maya).select());
await refused("whose record it is cannot be changed", lina.from("people").update({ owner_user_id: sara.uid }).eq("id", maya).select());
await refused("another person's paper cannot be put on your record", sara.from("records").insert({ family_id: saraFam, person_id: saraMe, title: "x", file_path: p2 }).select());

// ---- A partner: joins, but private first ----
const invite = (c, more) => must(c.from("invites").insert({ family_id: fam, created_by: c.uid, role: "viewer", ...more }).select("id, token").single());
await refused("nobody can invite someone to become the keeper", lina.from("invites").insert({ family_id: fam, created_by: lina.uid, role: "keeper" }).select());
await refused("an invitation cannot last longer than 7 days", lina.from("invites").insert({ family_id: fam, created_by: lina.uid, expires_at: day(60) }).select());
const inv = await invite(lina, { role: "editor" });
await refused("an invitation cannot be made stronger later", lina.from("invites").update({ child_ids: [maya] }).eq("id", inv.id).select());
await must(karim.rpc("accept_invite", { invite_token: inv.token }));
await refused("an invitation works once", sara.rpc("accept_invite", { invite_token: inv.token }));
ok("an old-style invitation opens no record at all", !(await must(karim.from("people").select("id"))).length);
const kMe = await add(karim, fam, "Karim", { is_self: true });
await must(karim.from("allergies").insert({ family_id: fam, person_id: kMe, substance: "Dust" }));
ok("Karim keeps his own record in the same family", (await rows(karim, "allergies", kMe)).length === 1);
ok("Lina, who keeps the family, cannot see Karim's record", !(await must(lina.from("people").select("id").eq("id", kMe))).length && !(await rows(lina, "allergies", kMe)).length);
const share = (level, parts = []) => must(lina.rpc("share_my_record", { member: karim.uid, new_level: level, new_parts: parts }));
await refused("he cannot share her record to himself", karim.rpc("share_my_record", { member: karim.uid, new_level: "everything" }));

await share("card");
ok("card: name, allergies, current medicines, conditions", (await rows(karim, "allergies", me)).length === 1 && (await rows(karim, "medications", me)).map((m) => m.local_name).join() === "Iron" && (await rows(karim, "conditions", me)).map((m) => m.name).join() === "Low iron");
ok("card: no records, growth, pregnancy or doctors", !(await rows(karim, "records", me)).length && !(await rows(karim, "growth_measurements", me)).length && !(await rows(karim, "pregnancies", me)).length && !(await must(karim.from("doctors").select("id"))).length);
ok("card: my page stays closed", (await must(karim.rpc("get_person_page", { pid: me }))) === null);
await share("card", ["pregnancy"]);
ok("pregnancy shows only when she adds it", (await rows(karim, "pregnancies", me)).length === 1 && (await titles(karim, me)) === "Scan", await titles(karim, me));
await share("page");
const page = await must(karim.rpc("get_person_page", { pid: me }));
ok("page: shows the page without private parts", page.records.map((r) => r.title).join() === "Blood" && !JSON.stringify(page).match(/Therapy|STI|Scan|Mind pill|Low mood|due_date/) && page.pregnancy_due === null, page);
ok("page: original papers stay closed", !(await rows(karim, "records", me)).length && !(await opens(karim, p1)));
await share("everything");
ok("everything: no private part", (await titles(karim, me)) === "Blood", await titles(karim, me));
ok("everything: he can open that paper, not the private one", (await opens(karim, p1)) && !(await opens(karim, p2)));
ok("everything: only the doctor on a record he can see", (await must(karim.from("doctors").select("name"))).map((d) => d.name).join() === "Dr One");
ok("everything: he is told only what he was given", (await must(karim.from("person_access").select("level, parts"))).every((a) => a.level === "everything" && !a.parts.length));
ok("everything: her children stay closed", !(await must(karim.from("people").select("id").in("id", [maya, adam, huda]))).length);
await refused("he cannot change her record", karim.from("records").update({ title: "x" }).eq("id", blood.id).select());
await refused("he cannot delete her record", karim.from("records").delete().eq("id", blood.id).select());
await refused("he cannot add to her record", rec(karim, me, "x"));
await refused("he cannot raise his own share", karim.from("person_access").update({ parts: ["mental_health"] }).eq("person_id", me).select());
await refused("he cannot make a link to her record", karim.from("share_links").insert({ family_id: fam, person_id: me, created_by: karim.uid, expires_at: day(1) }).select());
await share("everything", ["mental_health"]);
ok("mental health shows only when she adds it", (await titles(karim, me)) === "Blood,Therapy,Therapy without a kind", await titles(karim, me));
await share("everything", ["mental_health", "pregnancy"]);
ok("something in two private parts needs both", (await titles(karim, me)).includes("Therapy in pregnancy") && !(await titles(karim, me)).includes("STI"));
await must(lina.rpc("stop_sharing_my_record", { member: karim.uid }));
ok("stopping works at once, papers too", !(await must(karim.from("people").select("id").eq("id", me))).length && !(await rows(karim, "records", me)).length && !(await opens(karim, p1)));

// ---- The other parent ----
await refused("he cannot make himself a parent", karim.rpc("add_other_parent", { pid: maya, member: karim.uid }));
await refused("her own record cannot get a second manager", lina.rpc("add_other_parent", { pid: me, member: karim.uid }));
await must(lina.rpc("add_other_parent", { pid: maya, member: karim.uid }));
ok("the other parent sees that child only", (await must(karim.from("people").select("full_name"))).map((p) => p.full_name).sort().join() === "Karim,Maya");
ok("both parents see all of the child", (await rows(karim, "records", maya)).length === 2);
const p4 = await paper(karim, fam); const byK = await must(rec(karim, maya, "Flu", { type: "vaccine", file_path: p4 }));
ok("the other parent can add, and Lina can open it", await opens(lina, p4));
await refused("a parent cannot turn the other parent into a helper", lina.rpc("add_helper", { pid: maya, member: karim.uid }).then(async () => ({ data: (await rows(karim, "records", maya)).length === 3 ? [] : [1] })));
await must(lina.rpc("end_helper", { pid: maya, member: karim.uid })); ok("a parent cannot remove the other parent", (await rows(karim, "records", maya)).length === 3);
await refused("not by ending his place in the family either", lina.from("family_memberships").delete().eq("user_id", karim.uid).select());
await refused("one parent alone cannot delete the child's whole record", lina.from("people").delete().eq("id", maya).select());
await must(lina.from("records").delete().eq("id", byK.id)); await lina.storage.from("records").remove([p4]);
ok("deleting a record also removes its paper, whoever uploaded it", !(await opens(karim, p4)) && !(await god.storage.from("records").download(p4)).data);

// ---- A helper ----
const hInv = await invite(lina, { child_ids: [maya], child_level: "helper" });
await refused("an invitation cannot offer someone else's record", karim.from("invites").insert({ family_id: fam, created_by: karim.uid, child_ids: [adam] }).select());
await refused("an invitation cannot offer an adult's record as a child", lina.from("invites").insert({ family_id: fam, created_by: lina.uid, child_ids: [me] }).select());
ok("another parent cannot read or use her invitation", !(await must(karim.from("invites").select("token").eq("id", hInv.id))).length);
await must(rosa.rpc("accept_invite", { invite_token: hInv.token }));
ok("a helper sees one child", (await must(rosa.from("people").select("full_name"))).map((p) => p.full_name).join() === "Maya");
ok("a helper sees nothing private of the child", (await titles(rosa, maya)) === "MMR", await titles(rosa, maya));
await refused("a helper cannot add a record", rec(rosa, maya, "x"));
await refused("a helper cannot change the child", rosa.from("people").update({ full_name: "x" }).eq("id", maya).select());
await refused("a helper cannot make a link", rosa.from("share_links").insert({ family_id: fam, person_id: maya, created_by: rosa.uid, expires_at: day(1) }).select());
await refused("a helper cannot invite", rosa.from("invites").insert({ family_id: fam, created_by: rosa.uid }).select());
await refused("a helper cannot add people", rosa.from("people").insert({ family_id: fam, full_name: "x" }).select());
ok("a helper cannot upload papers", !(await paper(rosa, fam)));
ok("a helper does not see everyone's name and email", (await must(rosa.rpc("family_member_names", { fid: fam }))).length === 2);
await must(karim.rpc("end_helper", { pid: maya, member: rosa.uid }));
ok("either parent can end a helper at once", !(await must(rosa.from("people").select("id"))).length && !(await opens(rosa, p3)));

// ---- An invitation that shares, and one that adds a parent ----
const oInv = await invite(lina, { role: "editor", share_level: "card", share_parts: ["pregnancy"], child_ids: [adam], child_level: "manager" });
await must(omar.rpc("accept_invite", { invite_token: oInv.token }));
ok("an invitation gives exactly what it says", (await must(omar.from("people").select("full_name"))).map((p) => p.full_name).sort().join() === "Adam,Lina" && (await titles(omar, me)) === "Scan");
await refused("her own invitation is not for herself", lina.rpc("accept_invite", { invite_token: (await invite(lina, {})).token }));

// ---- Photos ----
const photo = (c, person, family = fam) => c.storage.from("records").upload(`${family}/photos/${person}/${crypto.randomUUID()}.jpg`, new Blob(["x"], { type: "image/jpeg" }), { contentType: "image/jpeg" });
const ph = await photo(lina, me); ok("Lina can add her photo", !ph.error, ph.error);
ok("someone she shares with can see her photo", await opens(omar, ph.data.path)); ok("someone she does not share with cannot", !(await opens(karim, ph.data.path)));
ok("nobody else can add a photo to her", !!(await photo(omar, me)).error); ok("a photo cannot sit under another family", !!(await photo(sara, saraMe, fam)).error);
ok("odd file names are refused, not a crash", !!(await sara.storage.from("records").upload("not-a-family/x.png", new Blob(["x"]))).error);

// ---- Links ----
const link = async (c, person, more = {}) => must(c.from("share_links").insert({ family_id: fam, person_id: person, created_by: c.uid, expires_at: day(1), ...more }).select("id, token").single());
const open = async (token) => must(nobody.rpc("get_shared_summary", { share_token: token }));
const l1 = await link(lina, me), s1 = await open(l1.token);
ok("fix 3: a link never holds mental health records", !JSON.stringify(s1).match(/Therapy|Mind pill|Low mood/), s1);
ok("a link leaves out every other private part", !JSON.stringify(s1).match(/STI|Scan|2027-06-22/) && s1.records.map((r) => r.title).join() === "Blood", s1);
ok("a link says nothing about accounts", !JSON.stringify(s1).match(/user_id|created_by|family_id/), s1.person);
ok("she can add a private part herself", (await open((await link(lina, me, { parts: ["mental_health"] })).token)).records.some((r) => r.title === "Therapy"));
const sec = await open((await link(lina, me, { sections: ["allergies"] })).token);
ok("a link shows only the sections she picked", sec.allergies.length === 1 && !sec.records.length && !sec.medications.length && !sec.conditions.length, sec);
const em = await open((await link(lina, me, { kind: "emergency", expires_at: day(30) })).token);
ok("the emergency card still works", em.kind === "emergency" && em.allergies.length === 1 && "blood_type" in em.person && !em.records && !JSON.stringify(em).match(/Mind pill|Low mood/), em);
const sch = await open((await link(lina, maya, { kind: "school", sections: ["vaccinations", "contact"] })).token);
ok("a school sees only what was picked", sch.records.map((r) => r.title).join() === "MMR" && "emergency_contact_name" in sch.person, sch);
await refused("a school link cannot hold private parts", lina.from("share_links").insert({ family_id: fam, person_id: maya, created_by: lina.uid, expires_at: day(1), kind: "school", parts: ["mental_health"] }).select());
await refused("fix 2: a link's end date cannot be moved", lina.from("share_links").update({ expires_at: day(20) }).eq("id", l1.id).select());
await refused("fix 2: nor together with a stop", lina.from("share_links").update({ expires_at: day(20), revoked: true }).eq("id", l1.id).select());
await refused("fix 2: a link cannot start longer than 30 days", lina.from("share_links").insert({ family_id: fam, person_id: me, created_by: lina.uid, expires_at: day(60) }).select());
await refused("a link cannot be made in someone else's name", lina.from("share_links").insert({ family_id: fam, person_id: me, created_by: karim.uid, expires_at: day(1) }).select());
ok("nobody else sees her links", !(await rows(karim, "share_links", me)).length && !(await rows(omar, "share_links", me)).length);
await must(lina.from("share_links").update({ revoked: true }).eq("id", l1.id)); ok("a stopped link is closed", (await open(l1.token)) === null);
await refused("a stopped link cannot be started again", lina.from("share_links").update({ revoked: false }).eq("id", l1.id).select());
ok("a made-up link is closed", (await open("nope")) === null);

// ---- Taking over ----
await refused("only the keeper can hand over", karim.rpc("transfer_keeper", { fid: fam, member: karim.uid }));
await must(lina.rpc("transfer_keeper", { fid: fam, member: karim.uid }));
ok("taking over opens children and the parent she cares for", (await must(karim.from("people").select("full_name"))).map((p) => p.full_name).sort().join() === "Adam,Huda,Karim,Maya");
ok("taking over never opens her own record", !(await rows(karim, "records", me)).length && !(await rows(karim, "allergies", me)).length);
ok("she keeps her own record and the children", (await must(lina.from("people").select("id"))).length === 4);
await refused("the new keeper cannot put her out of the family", karim.from("family_memberships").delete().eq("user_id", lina.uid).select());
await must(karim.from("family_memberships").delete().eq("user_id", rosa.uid)); ok("but can end a helper's place", !(await must(rosa.from("family_memberships").select("*").eq("family_id", fam))).length);
console.log(`${right} right, ${wrong} wrong`); process.exit(wrong ? 1 : 0);
