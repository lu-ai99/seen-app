// Checks that someone who already keeps a family can join a second one, and neither family sees more than it was given.
// Needs a LOCAL Supabase with every migration applied:
//   API=http://127.0.0.1:54321 ANON=... SERVICE=... node supabase/tests/two_families.test.mjs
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
const fails = async (what, q) => { const { data, error } = await q; ok(what, !!error || (Array.isArray(data) && !data.length), data); };
async function join(name) {
  const email = `${name}-${run}@example.com`, password = "made-up-password-1";
  const uid = (await must(god.auth.admin.createUser({ email, password, email_confirm: true }))).user.id;
  const c = createClient(API, ANON, opts);
  await must(c.auth.signInWithPassword({ email, password }));
  await must(c.from("profiles").upsert({ user_id: uid, display_name: name }));
  return Object.assign(c, { uid });
}
const add = (c, family_id, full_name, more = {}) => must(c.from("people").insert({ family_id, full_name, ...more }).select("id").single()).then((p) => p.id);
const row = (c, table, family_id, person_id, more) => must(c.from(table).insert({ family_id, person_id, ...more }).select("id").single()).then((r) => r.id);
const file = async (c, path) => { await must(c.storage.from("records").upload(path, new Blob(["made up"], { type: "image/png" }), { contentType: "image/png" })); return path; };
const paper = (c, fam) => file(c, `${fam}/${crypto.randomUUID()}.png`);
const opens = async (c, path) => !!(await c.storage.from("records").download(path)).data;
const invite = async (from, family_id, child_ids, child_level = "manager") => (await must(from.from("invites").insert({
  family_id, created_by: from.uid, label: "x", role: child_level === "helper" ? "viewer" : "editor", child_ids, child_level }).select("token").single())).token;
const accept = async (from, family_id, who, child_ids, level) => must(who.rpc("accept_invite", { invite_token: await invite(from, family_id, child_ids, level) }));

/** Everything one person can read through the API, in every table there is, as "table:row". */
const api = await (await fetch(`${API}/rest/v1/`, { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } })).json();
const TABLES = Object.keys(api.definitions);
ok("the list of tables was read", ["people", "records", "doctors", "reminders", "care_notes", "health_pictures"].every((t) => TABLES.includes(t)), TABLES);
async function view(c) {
  const all = await Promise.all(TABLES.map(async (t) => ((await c.from(t).select("*")).data ?? []).map((r) => `${t}:${JSON.stringify(r)}`)));
  return new Set(all.flat());
}
const gained = (after, before) => [...after].filter((x) => !before.has(x));

// Two families that do not know each other, each with a full record
async function family(name, child, parent) {
  const c = await join(name), fam = await must(c.rpc("create_family", { family_name: `${name}’s family` }));
  const me = await add(c, fam, name, { is_self: true }), kid = await add(c, fam, child, { relationship: "Child" }), old = await add(c, fam, parent, { relationship: "Parent" });
  const doctor = (await must(c.from("doctors").insert({ family_id: fam, name: `Dr ${name}`, specialty: "Paediatrician" }).select("id").single())).id;
  const files = {};
  for (const [who, pid] of [["me", me], ["kid", kid], ["old", old]]) {
    files[who] = await paper(c, fam);
    const r = await row(c, "records", fam, pid, { title: `${name} ${who} test`, type: "visit", file_path: files[who], doctor_id: who === "me" ? doctor : null });
    await row(c, "medications", fam, pid, { local_name: `${name} ${who} medicine` });
    await row(c, "conditions", fam, pid, { name: `${name} ${who} condition` });
    await row(c, "allergies", fam, pid, { substance: `${name} ${who} allergy` });
    await row(c, "care_notes", fam, pid, { kind: "event", happened_on: "2026-12-01", title: `${name} ${who} note` });
    await row(c, "growth_measurements", fam, pid, { measured_on: "2026-12-01", weight_kg: 10 });
    await row(c, "health_pictures", fam, pid, { title: `${name} ${who} picture`, file_path: await paper(c, fam) });
    await row(c, "reminders", fam, pid, { kind: "visit", title: `${name} ${who} reminder`, record_id: r, minutes_before: [120] });
    await row(c, "share_links", fam, pid, { created_by: c.uid, kind: "summary", expires_at: new Date(Date.now() + 864e5).toISOString() });
    files[`${who}Photo`] = await file(c, `${fam}/photos/${pid}/${crypto.randomUUID()}.png`);
  }
  return { c, fam, me, kid, old, doctor, files, name };
}
const [L, S] = await Promise.all([family("Lina", "Maya", "Huda"), family("Sara", "Omar", "Aziz")]);
const [nadia, rosa] = await Promise.all(["nadia", "rosa"].map(join));   // Nadia is Omar's other parent, Rosa his helper
await accept(S.c, S.fam, nadia, [S.kid]);
await accept(S.c, S.fam, rosa, [S.kid], "helper");
const start = await Promise.all([L.c, S.c, nadia, rosa].map(view));

// ---------- Sara, who has her own family, becomes the other parent of Maya ----------
await accept(L.c, L.fam, S.c, [L.kid]);
const [l1, s1, n1, r1] = await Promise.all([L.c, S.c, nadia, rosa].map(view));
const about = (x) => { const r = JSON.parse(x.slice(x.indexOf(":") + 1)); return { t: x.slice(0, x.indexOf(":")), r }; };
ok("Sara loses nothing she had", [...start[1]].every((x) => s1.has(x)), [...start[1]].filter((x) => !s1.has(x)));
const news = gained(s1, start[1]).map(about);
const notMaya = news.filter(({ t, r }) => !(r.person_id === L.kid || (t === "people" && r.id === L.kid) || (t === "families" && r.id === L.fam) || (t === "family_memberships" && r.family_id === L.fam)));
ok("everything new Sara sees is about Maya", !notMaya.length, notMaya);
ok("Sara sees Maya's whole record", ["records", "medications", "conditions", "allergies", "care_notes", "growth_measurements", "health_pictures"].every((t) => news.some((n) => n.t === t && n.r.person_id === L.kid)), news.map((n) => n.t));
ok("Sara does not get Lina's reminders", !news.some((n) => n.t === "reminders"));
const forLina = gained(l1, start[0]).map(about).filter(({ t, r }) => !["invites", "family_memberships", "person_access", "activity"].includes(t) || (r.family_id ?? L.fam) !== L.fam || (["person_access", "activity"].includes(t) && r.person_id !== L.kid));
ok("Lina sees nothing of Sara's family", !forLina.length, forLina);
ok("Omar's other parent sees nothing new", !gained(n1, start[2]).length, gained(n1, start[2]));
ok("Omar's helper sees nothing new", !gained(r1, start[3]).length, gained(r1, start[3]));
for (const w of ["me", "mePhoto", "old", "oldPhoto"]) ok(`Sara cannot open the file: ${w}`, !(await opens(S.c, L.files[w])));
for (const w of ["kid", "kidPhoto"]) ok(`Sara opens Maya's file: ${w}`, await opens(S.c, L.files[w]));
for (const w of Object.keys(S.files)) ok(`Lina cannot open Sara's file: ${w}`, !(await opens(L.c, S.files[w])));
for (const w of Object.keys(L.files)) ok(`Nadia cannot open Lina's file: ${w}`, !(await opens(nadia, L.files[w])));
const names = async (c, fid) => (await must(c.rpc("family_member_names", { fid }))).map((m) => m.display_name).sort().join();
ok("Lina's list holds Sara and nobody else of hers", (await names(L.c, L.fam)) === "Lina,Sara");
ok("Lina cannot ask who is in Sara's family", (await names(L.c, S.fam)) === "");
ok("Nadia cannot ask who is in Lina's family", (await names(nadia, L.fam)) === "");
ok("Nadia still sees only her own side", (await names(nadia, S.fam)) === "Sara,nadia,rosa", await names(nadia, S.fam));

// ---------- What Sara saves can only land in the family of the person it is about ----------
const extra = [["records", { title: "x", type: "lab" }], ["medications", { local_name: "x" }], ["conditions", { name: "x" }], ["allergies", { substance: "x" }], ["growth_measurements", { measured_on: "2026-12-01", weight_kg: 5 }],
  ["care_notes", { kind: "event", happened_on: "2026-12-01", title: "x" }], ["pregnancies", { due_date: "2027-05-01" }], ["share_links", { created_by: S.c.uid, kind: "summary", expires_at: new Date(Date.now() + 864e5).toISOString() }]];
for (const [t, more] of extra) {
  await fails(`${t}: Maya's cannot be filed under Sara's family`, S.c.from(t).insert({ family_id: S.fam, person_id: L.kid, ...more }).select("id"));
  await fails(`${t}: Omar's cannot be filed under Lina's family`, S.c.from(t).insert({ family_id: L.fam, person_id: S.kid, ...more }).select("id"));
  await fails(`${t}: nothing can be added about Lina`, S.c.from(t).insert({ family_id: L.fam, person_id: L.me, ...more }).select("id"));
  const id = await row(S.c, t, L.fam, L.kid, more);
  ok(`${t}: Maya's reaches Lina`, (await must(L.c.from(t).select("family_id").eq("id", id)))[0]?.family_id === L.fam);
  ok(`${t}: Maya's never reaches Nadia`, !(await must(nadia.from(t).select("id").eq("id", id))).length);
  const own = await row(S.c, t, S.fam, S.kid, more);
  ok(`${t}: Omar's never reaches Lina`, !(await must(L.c.from(t).select("id").eq("id", own))).length);
}
await fails("Maya's paper cannot come from Sara's folder", S.c.from("records").insert({ family_id: L.fam, person_id: L.kid, title: "x", type: "lab", file_path: await paper(S.c, S.fam) }).select("id"));
const mayaPaper = await paper(S.c, L.fam);
await row(S.c, "records", L.fam, L.kid, { title: "By Sara", type: "lab", file_path: mayaPaper });
ok("a paper Sara adds for Maya opens for Lina", await opens(L.c, mayaPaper));
ok("and not for Nadia", !(await opens(nadia, mayaPaper)));
ok("a photo of Maya cannot go into Sara's folder", !!(await S.c.storage.from("records").upload(`${S.fam}/photos/${L.kid}/x.png`, new Blob(["x"]))).error);
await fails("Sara's own doctor cannot be linked to Maya", S.c.from("records").insert({ family_id: L.fam, person_id: L.kid, title: "x", type: "visit", doctor_id: S.doctor }).select("id"));
await fails("Maya cannot be moved to another family", S.c.from("people").update({ family_id: S.fam }).eq("id", L.kid).select("id"));

// ---------- Sara passes on only what is hers to pass on ----------
const tries = (family_id, child_ids) => S.c.from("invites").insert({ family_id, created_by: S.c.uid, label: "x", role: "editor", child_ids, child_level: "manager" }).select("id");
await fails("Sara cannot invite anyone to Huda", tries(L.fam, [L.old]));
await fails("Sara cannot make Nadia a parent of Maya: Nadia is not in that family", S.c.rpc("add_other_parent", { pid: L.kid, member: nadia.uid }));
await fails("Sara cannot make Lina a helper of Omar without inviting her", S.c.rpc("add_helper", { pid: S.kid, member: L.c.uid }));
await fails("Sara cannot share her own record with Lina without inviting her", S.c.rpc("share_my_record", { member: L.c.uid, new_level: "card" }));
// An invitation that mixes two families gives only the people of its own family
const mixed = await join("mixed");
const made = await tries(S.fam, [S.kid, L.kid]);
if (!made.error) {
  await must(mixed.rpc("accept_invite", { invite_token: (await must(S.c.from("invites").select("token").eq("id", made.data[0].id).single())).token }));
  ok("a mixed invitation never opens Maya", (await must(mixed.from("people").select("id"))).map((p) => p.id).join() === S.kid);
}
const page = JSON.stringify(await must(nobody.rpc("get_shared_summary", { share_token: (await must(S.c.from("share_links").select("token").eq("person_id", L.kid).eq("created_by", S.c.uid).limit(1).single())).token })));
ok("Sara's link for Maya shows Maya only", page.includes("Maya") && !/Omar|Sara me|Lina me|Huda|Aziz/.test(page), page.slice(0, 300));

// ---------- Lina joins Sara's family too: each still chooses what to share ----------
const before = await view(L.c);
await accept(S.c, S.fam, L.c, []);
const seen = gained(await view(L.c), before).map(about).filter(({ t }) => !["families", "family_memberships"].includes(t));
ok("joining as a partner shows Lina nothing yet", !seen.length, seen);
await must(S.c.rpc("share_my_record", { member: L.c.uid, new_level: "card" }));
const card = gained(await view(L.c), before).map(about).filter(({ t, r }) => !["families", "family_memberships", "person_access"].includes(t) && r.person_id !== S.me && r.id !== S.me);
ok("a shared card shows Lina only Sara", !card.length, card);
ok("a shared card does not open Sara's papers", !(await must(L.c.from("records").select("id").eq("person_id", S.me))).length && !(await opens(L.c, S.files.me)));
ok("Sara still sees nothing of Lina's own record", !(await must(S.c.from("people").select("id").in("id", [L.me, L.old]))).length);
await must(S.c.rpc("stop_sharing_my_record", { member: L.c.uid }));
ok("and it stops again", !(await must(L.c.from("people").select("id").eq("id", S.me))).length);

// ---------- A helper who keeps a family of their own ----------
const T = await family("Tom", "Zoe", "Ben");
await accept(L.c, L.fam, T.c, [L.kid], "helper");
ok("Tom the helper sees Maya and his own three", (await must(T.c.from("people").select("id"))).map((p) => p.id).sort().join() === [L.kid, T.me, T.kid, T.old].sort().join());
await fails("Tom cannot add to Maya's record", T.c.from("records").insert({ family_id: L.fam, person_id: L.kid, title: "x", type: "lab" }).select("id"));
await fails("nor by filing it under his own family", T.c.from("records").insert({ family_id: T.fam, person_id: L.kid, title: "x", type: "lab" }).select("id"));
ok("Tom still adds to his own child's record", !!(await row(T.c, "records", T.fam, T.kid, { title: "ok", type: "lab" })));
await fails("Tom cannot invite people to Lina's family", T.c.from("invites").insert({ family_id: L.fam, created_by: T.c.uid, label: "x", role: "editor", child_ids: [], child_level: "manager" }).select("id"));
await must(L.c.rpc("end_helper", { pid: L.kid, member: T.c.uid }));
ok("once ended Tom sees his own three", (await must(T.c.from("people").select("id"))).length === 3);

// ---------- Leaving ----------
const papers = await must(S.c.rpc("prepare_account_deletion"));
ok("deleting Sara's account does not take Maya's papers", !papers.includes(mayaPaper) && !papers.some((p) => Object.values(L.files).includes(p)), papers);
if (papers.length) await must(S.c.storage.from("records").remove(papers));
await must(S.c.rpc("delete_my_account"));
ok("Maya's record is still there for Lina, with what Sara added", (await must(L.c.from("records").select("title").eq("person_id", L.kid))).some((r) => r.title === "By Sara") && await opens(L.c, mayaPaper));
ok("Omar is still there for Nadia", (await must(nadia.from("people").select("id").eq("id", S.kid))).length === 1);
ok("Sara's own record is gone", !(await must(god.from("people").select("id").eq("id", S.me))).length);

console.log(`${right} right, ${wrong} wrong`);
process.exit(wrong ? 1 : 0);
