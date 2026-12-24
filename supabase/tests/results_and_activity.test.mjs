// Checks 0008 through the real API, with made-up people: results, long-term conditions, links of picked papers, family activity.
// Needs a LOCAL Supabase with every migration applied:
//   API=http://127.0.0.1:54321 ANON=... SERVICE=... DB=postgresql://... node supabase/tests/results_and_activity.test.mjs
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const { createClient } = createRequire(process.cwd() + "/")("@supabase/supabase-js");
const { API, ANON, SERVICE, DB } = process.env;
if (![API, DB].every((u) => /127\.0\.0\.1|localhost/.test(u ?? ""))) throw new Error("Only for a local test copy");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const god = createClient(API, SERVICE, opts), nobody = createClient(API, ANON, opts);
const sql = (q) => execFileSync("psql", [DB, "-qAt", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();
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
const must = async (q) => { const { data, error } = await q; if (error) throw Error(error.message); return data; };
const refused = async (what, q) => { const { data, error } = await q; ok(what, !!error || (Array.isArray(data) && !data.length), data); };
const limited = async (what, reason, q) => { const { data, error } = await q; ok(what, error?.code === "PT402" && error.details === reason, { data, error }); };
const count = async (what, n, q) => { const { data, error } = await q; ok(what, !error && data.length === n, { data, error }); };

const [lina, karim, rosa, eve, boss] = await Promise.all(["lina", "karim", "rosa", "eve", "boss"].map(join));
sql(`insert into private.admins (user_id) values ('${boss.uid}')`);
const limits = (on) => must(boss.rpc("admin_set_limits", { turned_on: on }));
await limits(false);
const family_id = await must(lina.rpc("create_family", { family_name: "Lina’s family" }));
const me = (await must(lina.from("people").insert({ family_id, full_name: "Lina", is_self: true }).select("id").single())).id;
const maya = (await must(lina.from("people").insert({ family_id, full_name: "Maya", relationship: "Child" }).select("id").single())).id;
const evesFamily = await must(eve.rpc("create_family", { family_name: "Eve’s family" }));
const eves = (await must(eve.from("people").insert({ family_id: evesFamily, full_name: "Eve", is_self: true }).select("id").single())).id;
const come = async (who, more) => must(who.rpc("accept_invite", { invite_token: (await must(lina.from("invites").insert({ family_id, created_by: lina.uid, role: "editor", ...more }).select("token").single())).token }));
await come(karim, { child_ids: [maya], child_level: "manager" });
await come(rosa, { child_ids: [maya], child_level: "helper", role: "viewer" });
const add = (c, table, person_id, row) => c.from(table).insert({ family_id, person_id, ...row }).select("id").single();
const made = async (...a) => (await must(add(...a))).id;
const paper = (person_id, title, more = {}) => made(lina, "records", person_id, { type: "lab", title, record_date: "2026-05-01", ...more });

// ---- Results ----
const value = { name: "Ferritin", printed: "12", value: 12, unit: "ng/mL", measured_on: "2026-05-01" };
const [blood, mind] = [await paper(me, "Blood test"), await paper(me, "Therapy plan", { type: "visit", specialty: "Psychiatrist" })];
await made(lina, "lab_values", me, { ...value, record_id: blood });
await made(lina, "lab_values", me, { ...value, name: "HIDDEN-MIND", record_id: mind });
await made(lina, "lab_values", me, { ...value, name: "HIDDEN-PART", part: "sexual_health" });
await count("she reads her own three", 3, lina.from("lab_values").select("id").eq("person_id", me));
await count("a partner with nothing shared reads none", 0, karim.from("lab_values").select("id").eq("person_id", me));
await must(lina.rpc("share_my_record", { member: karim.uid, new_level: "page" }));
await count("the page does not open the numbers", 0, karim.from("lab_values").select("id").eq("person_id", me));
await must(lina.rpc("share_my_record", { member: karim.uid, new_level: "everything" }));
{ const seen = await must(karim.from("lab_values").select("name").eq("person_id", me)); ok("everything opens only what is not private", seen.length === 1 && seen[0].name === "Ferritin", seen); }
await refused("a partner cannot add a number to her record", add(karim, "lab_values", me, value));
await refused("a partner cannot delete one", karim.from("lab_values").delete().eq("person_id", me).select("id"));
await refused("a stranger reads none", eve.from("lab_values").select("id").eq("person_id", me));
await refused("a number cannot point at someone else’s paper", add(lina, "lab_values", maya, { ...value, record_id: blood }));
await refused("a stranger cannot point at her paper", eve.from("lab_values").insert({ family_id: evesFamily, person_id: eves, ...value, record_id: blood }).select("id"));
await must(lina.rpc("bin_record", { rid: blood }));
await count("a paper in the bin takes its number along", 2, lina.from("lab_values").select("id").eq("person_id", me));
await must(lina.rpc("restore_record", { rid: blood }));
await count("and brings it back", 3, lina.from("lab_values").select("id").eq("person_id", me));

// ---- Long-term conditions ----
const asthma = await made(lina, "conditions", me, { name: "Asthma" });
const secret = await made(lina, "conditions", me, { name: "Secret", part: "private" });
const inhaler = await made(lina, "medications", me, { local_name: "Inhaler" });
for (const item of [{ record_id: blood }, { record_id: mind }, { medication_id: inhaler }, { test_name: "Ferritin" }, { test_name: "HIDDEN-PART" }]) await made(lina, "condition_items", me, { condition_id: asthma, ...item });
await made(lina, "condition_items", me, { condition_id: secret, record_id: blood });
await count("she reads everything she put there", 6, lina.from("condition_items").select("id"));
{ const seen = await must(karim.from("condition_items").select("condition_id, record_id, medication_id, test_name"));
  ok("a partner sees only what they can open anyway", seen.length === 3 && !seen.some((x) => x.record_id === mind || x.test_name === "HIDDEN-PART" || x.condition_id === secret), seen); }
await refused("the same thing twice", add(lina, "condition_items", me, { condition_id: asthma, record_id: blood }));
await refused("a paper of another person", add(lina, "condition_items", me, { condition_id: asthma, record_id: await paper(maya, "Maya’s test") }));
await refused("a condition of another person", add(lina, "condition_items", maya, { condition_id: asthma, test_name: "Ferritin" }));
await refused("two things in one line", add(lina, "condition_items", me, { condition_id: asthma, record_id: blood, medication_id: inhaler }));
await refused("a partner cannot add", add(karim, "condition_items", me, { condition_id: asthma, test_name: "Other" }));
{ const wrongPlace = await paper(me, "Really Maya’s"); await made(lina, "condition_items", me, { condition_id: asthma, record_id: wrongPlace });
  await made(lina, "lab_values", me, { ...value, name: "Moves", record_id: wrongPlace });
  await must(lina.from("records").update({ person_id: maya }).eq("id", wrongPlace));
  await count("a paper moved to someone else leaves the condition", 0, lina.from("condition_items").select("id").eq("record_id", wrongPlace));
  const moved = await must(lina.from("lab_values").select("person_id").eq("name", "Moves")); ok("and takes its number along", moved[0]?.person_id === maya, moved); }

// ---- A link of picked papers ----
await made(lina, "medications", me, { local_name: "PRIVATE-PILL", part: "mental_health" });
await made(lina, "conditions", me, { name: "PRIVATE-COND", part: "mental_health" });
await must(lina.from("pregnancies").insert({ family_id, person_id: me, due_date: "2027-03-01" }));
const other = await paper(me, "Other test");
const link = (c, record_ids, more = {}) => c.from("share_links").insert({ family_id, person_id: me, kind: "summary", created_by: c.uid, expires_at: day(1), record_ids, specialty: "Heart", sections: ["allergies", "medicines", "conditions"], ...more }).select("id, token, parts").single();
const open = async (l) => must(nobody.rpc("get_shared_summary", { share_token: l.token }));
{ const l = await must(link(lina, [blood, mind])); const page = await open(l), all = JSON.stringify(page);
  ok("only the picked papers", page.records.length === 2 && !all.includes("Other test"), page.records);
  ok("a private paper picked by name brings no other private thing", !/PRIVATE-|Secret/.test(all) && !page.pregnancy_due && all.includes("Inhaler"), page);
  ok("it says which kind of doctor", page.picked_for === "Heart");
  ok("the database writes the parts itself", l.parts.join() === "mental_health", l.parts);
  await must(lina.from("records").update({ part: "sexual_health" }).eq("id", blood));
  ok("a paper marked private later leaves the link", (await open(l)).records.length === 1);
  await must(lina.from("records").update({ part: null }).eq("id", blood));
  await must(lina.rpc("bin_record", { rid: blood })); ok("a paper in the bin leaves the link", (await open(l)).records.length === 1); await must(lina.rpc("restore_record", { rid: blood }));
  await refused("a link’s papers cannot be changed", lina.from("share_links").update({ record_ids: [other] }).eq("id", l.id).select("id")); }
{ const l = await must(link(lina, [blood], { parts: ["mental_health", "pregnancy"] })); ok("extra parts asked for are dropped", l.parts.length === 0, l.parts); }
{ const l = await must(link(lina, null)); ok("a link without picks works as before", (await open(l)).records.length === 0 && !("picked_for" in (await open(l)))); }
await refused("someone else’s paper cannot be picked", link(lina, [await paper(maya, "Maya’s other")]));
await refused("an empty list of papers", link(lina, []));
await refused("picked papers never go to a school", link(lina, [blood], { kind: "school" }));
await refused("a partner cannot make one", link(karim, [blood]));

// ---- Family activity ----
const feed = async (c) => (await must(c.from("activity").select("person_id, actor_id, what, item_id").order("id")));
ok("nothing about an adult’s own record is ever written down", sql(`select count(*) from public.activity where person_id = '${me}'`) === "0");
{ const before = (await feed(lina)).length;
  const fever = await must(rosa.from("care_notes").insert({ family_id, person_id: maya, kind: "event", title: "Fever", happened_on: "2026-12-20", created_by: rosa.uid }).select("id").single());
  const nuts = await made(karim, "allergies", maya, { substance: "Nuts" }); await must(karim.from("allergies").delete().eq("id", nuts));
  const shot = await made(karim, "records", maya, { type: "vaccine", title: "MMR" }); await must(karim.rpc("bin_record", { rid: shot })); await must(karim.rpc("restore_record", { rid: shot }));
  const now = (await feed(lina)).slice(before);
  ok("what each did, in order", now.map((x) => x.what).join() === "note,allergy,allergy_gone,record,record_gone,record_back", now);
  ok("and who", now[0].actor_id === rosa.uid && now[1].actor_id === karim.uid && now[0].item_id === fever.id, now);
  ok("no words from the record are copied", !JSON.stringify(sql(`select json_agg(a) from public.activity a`)).match(/Fever|Nuts|MMR/)); }
ok("a new helper and parent are in it", (await feed(lina)).filter((x) => x.what === "access").map((x) => x.item_id).sort().join() === [karim.uid, rosa.uid].sort().join());
ok("the other parent reads the same", (await feed(karim)).length === (await feed(lina)).length);
await count("a helper reads none", 0, rosa.from("activity").select("id"));
await count("a stranger reads none", 0, eve.from("activity").select("id"));
await count("nobody signed out reads any", 0, nobody.from("activity").select("id").then((r) => ({ data: r.data ?? [], error: null })));
await refused("nobody can write one", lina.from("activity").insert({ person_id: maya, what: "note" }).select("id"));
await refused("or delete one", lina.from("activity").delete().eq("person_id", maya).select("id"));

// ---- The days of a medicine ----
const syrup = await made(lina, "medications", maya, { local_name: "Syrup", started_on: day(-9) });
const days = (who, d) => who.from("medications").update(d).eq("id", syrup).select("id");
await refused("a last day before the first", days(lina, { stopped_on: day(-10), is_current: false }));
await refused("stopped and still taken", days(lina, { stopped_on: day(-1) }));
await refused("a helper cannot stop a medicine", days(rosa, { stopped_on: day(-1), is_current: false }));
ok("the other parent can", (await must(days(karim, { stopped_on: day(-1), is_current: false }))).length === 1);
ok("and it is in the family activity", (await feed(lina)).some((x) => x.what === "medicine_stopped" && x.actor_id === karim.uid));

// ---- Plans ----
const link2 = () => link(lina, [blood]);
await limits(true);
await limited("Free: no new results", "results_over_time", add(lina, "lab_values", me, value));
await limited("Free: nothing new in a condition", "long_condition", add(lina, "condition_items", me, { condition_id: asthma, test_name: "New" }));
await must(lina.from("share_links").update({ revoked: true }).eq("person_id", me));
await limited("Free: no page for one specialty", "specialty_page", link2());
await count("Free: what is there can be read", 3, lina.from("lab_values").select("id").eq("person_id", me));
await count("Free: no family activity", 0, lina.from("activity").select("id"));
ok("Free: and deleted", (await must(lina.from("condition_items").delete().eq("condition_id", secret).select("id"))).length === 1);
await must(boss.rpc("admin_give_plan", { member: lina.uid, new_plan: "duo", until: day(30) }));
ok("Duo opens results", !(await add(lina, "lab_values", me, value)).error); ok("and a specialty page", !(await link2()).error); ok("and activity", (await feed(lina)).length > 0);
await limits(false);

// ---- Leaving ----
await must(rosa.rpc("prepare_account_deletion")); { const { error } = await rosa.rpc("delete_my_account"); ok("a helper’s account can be deleted", !error, error); }
await must(karim.rpc("prepare_account_deletion")); { const { error } = await karim.rpc("delete_my_account"); ok("a parent’s account can be deleted", !error, error); }
ok("the lines stay, without them", (await feed(lina)).some((x) => x.actor_id === null));
await must(lina.rpc("prepare_account_deletion")); { const { error } = await lina.rpc("delete_my_account"); ok("the keeper’s account can be deleted", !error, error); }
ok("nothing of theirs is left", ["lab_values", "condition_items", "activity"].every((t) => sql(`select count(*) from public.${t} where person_id in ('${me}', '${maya}')`) === "0"));

console.log(`${right} right, ${wrong} wrong`);
process.exit(wrong ? 1 : 0);
