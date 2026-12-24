// Checks 0007 (the bin, and deleting an account) through the real API and file storage, with made-up people.
// Needs a LOCAL Supabase with every migration applied:
//   API=http://127.0.0.1:54321 ANON=... SERVICE=... node supabase/tests/bin_and_deletion.test.mjs
import { createRequire } from "node:module";
const { createClient } = createRequire(process.cwd() + "/")("@supabase/supabase-js");
const { API, ANON, SERVICE } = process.env;
if (!/127\.0\.0\.1|localhost/.test(API ?? "")) throw new Error("Only for a local test copy");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const god = createClient(API, SERVICE, opts), nobody = createClient(API, ANON, opts);
let right = 0, wrong = 0;
const ok = (what, yes, saw) => { if (yes) right++; else { wrong++; console.log("WRONG ", what, JSON.stringify(saw)); } };
const run = Date.now();
const must = async (q) => { const { data, error } = await q; if (error) throw Error(error.message); return data; };
const fails = async (what, q) => { const { data, error } = await q; ok(what, !!error, data); };
async function join(name) {
  const email = `${name}-${run}@example.com`, password = "made-up-password-1";
  const uid = (await must(god.auth.admin.createUser({ email, password, email_confirm: true }))).user.id;
  const c = createClient(API, ANON, opts);
  await must(c.auth.signInWithPassword({ email, password }));
  return Object.assign(c, { uid });
}
const [lina, karim, nanny, sara] = await Promise.all(["lina7", "karim7", "nanny7", "sara7"].map(join));
const fam = await must(lina.rpc("create_family", { family_name: "Lina" }));
const saraFam = await must(sara.rpc("create_family", { family_name: "Sara" }));
const add = (c, family_id, full_name, more = {}) => must(c.from("people").insert({ family_id, full_name, ...more }).select("id").single()).then((p) => p.id);
const me = await add(lina, fam, "Lina", { is_self: true });
const maya = await add(lina, fam, "Maya", { relationship: "Child" });   // Karim is her other parent
const huda = await add(lina, fam, "Huda", { relationship: "Parent" });  // only Lina keeps her record
const saraMe = await add(sara, saraFam, "Sara", { is_self: true });
const invite = async (as, who, child_ids) => who.rpc("accept_invite", { invite_token: (await must(lina.from("invites").insert({ family_id: fam, created_by: lina.uid, label: "x", role: as === "manager" ? "editor" : "viewer", child_ids, child_level: as }).select("token").single())).token });
await must(invite("manager", karim, [maya]));
await must(invite("helper", nanny, [maya]));
const karimMe = await add(karim, fam, "Karim", { owner_user_id: karim.uid });
const put = async (c, path) => { await must(c.storage.from("records").upload(path, new Blob(["made up"], { type: "image/png" }), { contentType: "image/png" })); return path; };
const opens = async (c, path) => !!(await c.storage.from("records").download(path)).data;
const exists = async (path) => { const at = path.lastIndexOf("/"); return (await must(god.storage.from("records").list(path.slice(0, at), { limit: 1000 }))).some((f) => f.name === path.slice(at + 1)); };
const paper = (c, f) => put(c, `${f}/${crypto.randomUUID()}.png`);
const doctor = await must(lina.from("doctors").insert({ family_id: fam, name: "Dr One", specialty: "Paediatrician" }).select("id").single());
const rec = async (c, family_id, person_id, title, more = {}) => (await must(c.from("records").insert({ family_id, person_id, title, type: "lab", ...more }).select("id").single())).id;
const p1 = await paper(lina, fam), p2 = await paper(lina, fam), p3 = await paper(sara, saraFam);
const blood = await rec(lina, fam, me, "Blood", { file_path: p1 });
await rec(lina, fam, me, "Second");
const mmr = await rec(lina, fam, maya, "MMR", { file_path: p2, doctor_id: doctor.id });
await rec(lina, fam, huda, "Heart");
await rec(sara, saraFam, saraMe, "Sara blood", { file_path: p3 });
const titles = async (c, pid) => (await must(c.from("records").select("title").eq("person_id", pid))).map((r) => r.title).sort().join();

// ---------- The bin ----------
const link = await must(lina.from("share_links").insert({ family_id: fam, person_id: me, created_by: lina.uid, kind: "summary", expires_at: new Date(Date.now() + 864e5).toISOString() }).select("token").single());
const linkSays = async () => JSON.stringify(await must(nobody.rpc("get_shared_summary", { share_token: link.token })));
ok("the link shows the record first", (await linkSays()).includes("Blood"));
for (const [who, c] of [["a stranger", sara], ["a partner", karim], ["no account", nobody]]) await fails(`${who} cannot delete her record`, c.rpc("bin_record", { rid: blood }));
await fails("a helper cannot delete a child's record", nanny.rpc("bin_record", { rid: mmr }));
await must(lina.rpc("bin_record", { rid: blood }));
ok("a deleted record leaves her list", (await titles(lina, me)) === "Second");
ok("a deleted record leaves the link at once", !(await linkSays()).includes("Blood"));
ok("a deleted record leaves her page", !JSON.stringify(await must(lina.rpc("get_person_page", { pid: me }))).includes("Blood"));
const bin = await must(lina.rpc("my_bin"));
ok("the bin shows it with 30 days left", bin.length === 1 && bin[0].title === "Blood" && bin[0].days_left === 30, bin);
ok("nobody else sees her bin", !(await must(karim.rpc("my_bin"))).length && !(await must(nanny.rpc("my_bin"))).length && !(await must(sara.rpc("my_bin"))).length);
await fails("someone else cannot bring it back", karim.rpc("restore_record", { rid: blood }));
await must(lina.rpc("restore_record", { rid: blood }));
ok("it comes back with its paper", (await titles(lina, me)) === "Blood,Second" && (await opens(lina, p1)));
await must(karim.rpc("bin_record", { rid: mmr }));
ok("both parents see a child's bin", (await must(lina.rpc("my_bin"))).length === 1);
ok("a helper cannot open a deleted paper", !(await titles(nanny, maya)) && !(await opens(nanny, p2)));
await must(lina.rpc("restore_record", { rid: mmr }));
ok("the helper can open it again", (await titles(nanny, maya)) === "MMR" && (await opens(nanny, p2)));
const old = await rec(lina, fam, me, "Old");
await must(lina.rpc("bin_record", { rid: old }));
await must(god.from("records").update({ deleted_at: new Date(Date.now() - 31 * 864e5).toISOString() }).eq("id", old));
ok("after 30 days it is out of the bin", !(await must(lina.rpc("my_bin"))).length);
await fails("after 30 days it cannot come back", lina.rpc("restore_record", { rid: old }));
await must(karim.rpc("empty_bin"));
ok("someone else cannot empty her bin", (await must(god.from("records").select("id").eq("id", old))).length === 1);
await must(lina.rpc("empty_bin"));
ok("then it is gone for good", !(await must(god.from("records").select("id").eq("id", old))).length);
const p4 = await paper(lina, fam), gone = await rec(lina, fam, me, "Now", { file_path: p4 });
await must(lina.rpc("empty_bin", { rid: gone }));
ok("a record that is not in the bin is never deleted for good", (await titles(lina, me)).includes("Now"));
await must(lina.rpc("bin_record", { rid: gone }));
const left = await must(lina.rpc("empty_bin", { rid: gone }));
ok("deleting for good names the paper", left.length === 1 && left[0] === p4, left);
await must(lina.storage.from("records").remove(left));
ok("and the paper can then be removed", !(await exists(p4)) && !(await must(lina.rpc("empty_bin"))).length);

const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const visit = await rec(lina, fam, me, "Visit", { type: "visit", record_date: tomorrow });
await must(lina.from("reminders").insert({ family_id: fam, person_id: me, kind: "visit", title: "Visit", record_id: visit, minutes_before: [60] }));
const rings = async () => (await must(lina.from("reminders").select("id"))).length;
ok("a visit has its reminder", (await rings()) === 1);
await must(lina.rpc("bin_record", { rid: visit }));
ok("a deleted visit does not ring", (await rings()) === 0);
await must(lina.rpc("restore_record", { rid: visit }));
ok("its reminder comes back with it", (await rings()) === 1);
await must(lina.rpc("bin_record", { rid: visit })); await must(lina.rpc("empty_bin", { rid: visit }));

// ---------- Deleting an account ----------
const extra = await paper(lina, fam), picture = await paper(lina, fam), mayaExtra = await paper(lina, fam);
await must(lina.from("record_papers").insert([{ family_id: fam, person_id: me, record_id: blood, file_path: extra }, { family_id: fam, person_id: maya, record_id: mmr, file_path: mayaExtra }]));
await must(lina.from("health_pictures").insert({ family_id: fam, person_id: me, file_path: picture, title: "Rash" }));
await must(lina.from("care_notes").insert({ family_id: fam, person_id: maya, kind: "event", title: "Fever", happened_on: "2026-12-01" }));
const photo = await put(lina, `${fam}/photos/${me}/a.png`), mayaPhoto = await put(lina, `${fam}/photos/${maya}/a.png`), loose = await paper(lina, fam);
await must(lina.rpc("share_my_record", { member: karim.uid, new_level: "everything", new_parts: [] }));
const open = await must(lina.from("invites").insert({ family_id: fam, created_by: lina.uid, label: "y", role: "editor", child_ids: [], child_level: "helper" }).select("token").single());
const preview = await must(lina.rpc("account_deletion_preview"));
ok("the screen names what goes and what stays", preview.deleted.map((p) => p.full_name).join() === "Lina,Huda" && preview.kept.map((p) => p.full_name).join() === "Maya" && preview.records === 3, preview);
await fails("nothing is deleted while papers are left", lina.rpc("delete_my_account"));
ok("and nothing was", (await titles(lina, me)) === "Blood,Second");
await fails("no account cannot start it", nobody.rpc("prepare_account_deletion"));
await fails("no account cannot delete one", nobody.rpc("delete_my_account"));
const paths = await must(lina.rpc("prepare_account_deletion"));
ok("only her own papers and photo go", [...paths].sort().join() === [p1, photo, loose, extra, picture].sort().join(), paths);
await must(lina.storage.from("records").remove(paths));
await must(lina.rpc("delete_my_account"));
ok("her sign-in is gone", !!(await god.auth.admin.getUserById(lina.uid)).error);
ok("her record and Huda's are gone", !(await must(god.from("people").select("id").in("id", [me, huda]))).length && !(await must(god.from("records").select("id").in("person_id", [me, huda]))).length);
ok("her papers are gone", !(await exists(p1)) && !(await exists(photo)) && !(await exists(loose)) && !(await exists(extra)) && !(await exists(picture)));
ok("her link stopped", (await must(nobody.rpc("get_shared_summary", { share_token: link.token }))) === null);
await fails("her open invitation stopped", sara.rpc("accept_invite", { invite_token: open.token }));
ok("Maya stays with Karim, with her paper, photo and doctor", (await titles(karim, maya)) === "MMR" && (await opens(karim, p2)) && (await opens(karim, mayaPhoto)) && (await must(karim.from("doctors").select("name"))).length === 1);
ok("Maya's second photo and note stay too", (await opens(karim, mayaExtra)) && (await must(karim.from("care_notes").select("title"))).length === 1);
ok("Karim's own record stays", (await must(karim.from("people").select("id").eq("id", karimMe))).length === 1);
const members = await must(god.from("family_memberships").select("user_id, role").eq("family_id", fam));
ok("Karim, not the nanny, keeps the family now", members.length === 2 && members.find((m) => m.user_id === karim.uid).role === "keeper", members);
ok("the nanny still sees only Maya", (await must(nanny.from("people").select("full_name"))).map((p) => p.full_name).join() === "Maya");
ok("another family is untouched", (await titles(sara, saraMe)) === "Sara blood" && (await opens(sara, p3)));

const alone = await must(sara.rpc("prepare_account_deletion"));
await must(sara.storage.from("records").remove(alone));
await must(sara.rpc("delete_my_account"));
ok("someone alone takes the whole family record with them", !(await must(god.from("families").select("id").eq("id", saraFam))).length && !(await exists(p3)));

console.log(`${right} right, ${wrong} wrong`);
process.exit(wrong ? 1 : 0);
