// Checks the plan limits and the admin functions in 0006 through the real API, with made-up people.
// Needs a LOCAL Supabase with every migration applied:
//   API=http://127.0.0.1:54321 ANON=... SERVICE=... DB=postgresql://... node supabase/tests/plans.test.mjs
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
  return Object.assign(c, { uid: data.user.id, email });
}
const must = async (q) => { const { data, error } = await q; if (error) throw Error(error.message); return data; };
const refused = async (what, q) => { const { data, error } = await q; ok(what, !!error || (Array.isArray(data) && !data.length), data); };
/** Refused because of the plan, and for this reason. */
const limited = async (what, reason, q) => { const { data, error } = await q; ok(what, error?.code === "PT402" && error.details === reason, { data, error }); };
const allowed = async (what, q) => { const { data, error } = await q; ok(what, !error, error); return data; };

const [lina, karim, rosa, nina, boss, sara] = await Promise.all(["lina", "karim", "rosa", "nina", "boss", "sara"].map(join));
sql(`insert into private.admins (user_id) values ('${boss.uid}')`);
const start = async (c, name) => {
  const fam = await must(c.rpc("create_family", { family_name: `${name}’s family` }));
  const me = await must(c.from("people").insert({ family_id: fam, full_name: name, is_self: true }).select("id").single());
  return [fam, me.id];
};
const person = (c, family_id, full_name) => c.from("people").insert({ family_id, full_name, relationship: "Child" }).select("id").single();
async function paper(c, family_id, person_id, title = "Paper") {
  const file_path = `${family_id}/${crypto.randomUUID()}-a.png`;
  const up = await c.storage.from("records").upload(file_path, new Blob(["x"], { type: "image/png" }), { contentType: "image/png" });
  if (up.error) return up;
  return c.from("records").insert({ family_id, person_id, title, file_path }).select("id").single();
}
const papers = async (c, fam, pid, n) => { for (const r of await Promise.all(Array.from({ length: n }, () => paper(c, fam, pid)))) if (r.error) throw Error(r.error.message); };
const link = (c, family_id, person_id, kind = "summary") => c.from("share_links").insert({ family_id, person_id, kind, created_by: c.uid, expires_at: day(1) }).select("id").single();
const invite = (c, family_id, more = {}) => c.from("invites").insert({ family_id, created_by: c.uid, role: "viewer", ...more }).select("id, token").single();
const give = (c, plan, until = day(30)) => must(boss.rpc("admin_give_plan", { member: c.uid, new_plan: plan, until }));
const end = (c) => must(boss.rpc("admin_end_plan", { member: c.uid }));
const plan = (c) => must(c.rpc("my_plan"));
const limits = (on) => must(boss.rpc("admin_set_limits", { turned_on: on }));

// ---- Before the switch is on, nothing changes ----
await limits(false);
const [fam, me] = await start(lina, "Lina");
const maya = (await must(person(lina, fam, "Maya"))).id;
ok("limits off: a second person can be added on Free", !!maya);
await must(lina.from("records").insert({ family_id: fam, person_id: maya, title: "Before" }));
ok("limits off: every extra is open", (await plan(lina)).features.includes("all_visits") && (await plan(lina)).limits_on === false);
await limits(true);

// ---- Free ----
const free = await plan(lina);
ok("a new account is on Free", free.plan === "free" && free.limits_on === true && free.max_people === 1 && free.people_used === 2, free);
await limited("Free: no more people", "people", person(lina, fam, "Adam"));
await limited("someone added before stays, but takes no new papers", "person", paper(lina, fam, maya));
ok("what is already saved can still be read", (await must(lina.from("people").select("id").eq("id", maya))).length === 1);
await allowed("allergies are never limited", lina.from("allergies").insert({ family_id: fam, person_id: maya, substance: "Nuts" }));
await allowed("nor is something typed in your own record", lina.from("records").insert({ family_id: fam, person_id: me, title: "Visit", type: "visit" }));
await limited("a child the plan does not cover takes nothing typed either", "person", lina.from("records").insert({ family_id: fam, person_id: maya, title: "Visit", type: "visit" }));
await limited("nor new measurements", "person", lina.from("growth_measurements").insert({ family_id: fam, person_id: maya, measured_on: "2026-12-01", weight_kg: 9 }));
await papers(lina, fam, me, 14);
const many = await Promise.all([paper(lina, fam, me), paper(lina, fam, me), paper(lina, fam, me)]);
ok("Free: exactly 15 papers, even when three arrive together", many.filter((r) => !r.error).length === 1 && many.filter((r) => r.error?.code === "PT402").length === 2, many.map((r) => r.error));
const typed = await must(lina.from("records").insert({ family_id: fam, person_id: me, title: "Typed" }).select("id").single());
const spare = `${fam}/${crypto.randomUUID()}-b.png`; await must(lina.storage.from("records").upload(spare, new Blob(["x"], { type: "image/png" })));
await limited("Free: a paper cannot be slipped onto a typed record", "papers", lina.from("records").update({ file_path: spare }).eq("id", typed.id).select());
if (sql("select to_regclass('public.record_papers') is not null") === "t") {
  const extra = (record_id) => lina.from("record_papers").insert({ family_id: fam, person_id: me, record_id, file_path: spare }).select("id").single();
  await limited("Free: nor as the extra photo of a typed record", "papers", extra(typed.id));
  const [full] = await must(lina.from("records").select("id").eq("person_id", me).not("file_path", "is", null).limit(1));
  await allowed("a second photo of the same paper is not a new paper", extra(full.id));
}
const one = (await must(lina.from("records").select("id").eq("person_id", me).not("file_path", "is", null).limit(1)))[0];
await limited("a paper cannot be moved to someone the plan does not cover", "person", lina.from("records").update({ person_id: maya }).eq("id", one.id).select());
await allowed("a full record can still be corrected", lina.from("records").update({ title: "Better name" }).eq("id", one.id).select());
await allowed("a paper can still be deleted", lina.from("records").delete().eq("id", one.id).select());
await allowed("which makes room for one more", paper(lina, fam, me));
const l1 = await allowed("Free: one doctor's link", link(lina, fam, me));
await limited("Free: not a second one", "links", link(lina, fam, me));
await allowed("the emergency card's link is never limited", link(lina, fam, me, "emergency"));
await must(lina.from("share_links").update({ revoked: true }).eq("id", l1.id).select());
await allowed("a stopped link makes room", link(lina, fam, me));
if (sql("select to_regclass('public.record_papers') is not null") === "t") for (const [t, row] of [["care_notes", { kind: "event", title: "x", happened_on: "2026-12-01" }], ["health_entries", { part: "food", area: "Helps", title: "x" }]])
  await limited(`${t}: nothing new for a child the plan does not cover`, "person", lina.from(t).insert({ family_id: fam, person_id: maya, ...row }));
await limited("Free: no helper", "helpers", invite(lina, fam, { child_ids: [maya] }));
const pInv = await allowed("Free: a partner can be invited", invite(lina, fam, { role: "editor" }));

// ---- Nobody can get round it ----
for (const t of ["subscriptions", "plans"]) {
  await refused(`${t}: cannot be added to`, lina.from(t).insert(t === "plans" ? { key: "x", name: "x", position: 9 } : { user_id: lina.uid, source: "admin", plan: "family" }).select());
  await refused(`${t}: cannot be changed`, lina.from(t).update(t === "plans" ? { max_people: 99 } : { plan: "family" }).neq(t === "plans" ? "key" : "plan", "x").select());
  await refused(`${t}: cannot be deleted`, lina.from(t).delete().neq(t === "plans" ? "key" : "plan", "x").select());
  await refused(`${t}: closed without an account`, nobody.from(t).select("*"));
}
await refused("a second family cannot be started to get more room", lina.rpc("create_family", { family_name: "Two" }));
for (const [fn, args] of [["admin_accounts", {}], ["admin_overview", {}], ["admin_give_plan", { member: lina.uid, new_plan: "family", until: day(9) }], ["admin_end_plan", { member: lina.uid }], ["admin_set_limits", { turned_on: false }],
  ["admin_change_plan", { which: "free", people: 99, papers: 99, helpers: 9, links: 9, extras: [] }], ["store_event", { event_id: "e", event_at: day(0), member: lina.uid, new_plan: "family", new_status: "active", until: day(9) }]]) {
  await refused(`${fn} is closed to everyone else`, lina.rpc(fn, args));
  await refused(`${fn} is closed without an account`, nobody.rpc(fn, args));
}
ok("she is told she is not an admin", (await must(lina.rpc("is_admin"))) === false && (await must(boss.rpc("is_admin"))) === true);
const { error: strange } = await sara.from("records").insert({ family_id: fam, person_id: me, title: "x", file_path: "x" });
ok("a stranger learns nothing about someone's plan", !!strange && strange.code !== "PT402", strange);
const { error: strange2 } = await sara.from("people").insert({ family_id: fam, full_name: "x" });
ok("nor about a family's plan", !!strange2 && strange2.code !== "PT402", strange2);

// ---- A partner on Free ----
await must(karim.rpc("accept_invite", { invite_token: pInv.token }));
const kMe = (await allowed("a partner's own record is always allowed", karim.from("people").insert({ family_id: fam, full_name: "Karim", is_self: true }).select("id").single())).id;
await allowed("and has its own Free limit", paper(karim, fam, kMe));

// ---- Solo ----
await give(lina, "solo");
await allowed("Solo: more than 15 papers", paper(lina, fam, me));
await allowed("Solo: more than one link", link(lina, fam, me));
await limited("Solo: still one person", "people", person(lina, fam, "Adam"));
await limited("Solo: covers the payer, not the child", "person", paper(lina, fam, maya));
ok("Solo does not reach the partner", (await plan(karim)).plan === "free", await plan(karim));

// ---- Duo: two people, one helper ----
await give(lina, "duo");
await allowed("Duo: covers the child too", paper(lina, fam, maya));
const duo = await plan(lina);
ok("Duo: usage is counted", duo.plan === "duo" && duo.people_used === 3 && duo.helpers_used === 0 && duo.people.find((p) => p.person_id === maya)?.covered === true && duo.people.find((p) => p.person_id === me)?.papers === 16, duo);
ok("Duo: the third person falls back to Free", (await plan(karim)).plan === "free");
const hInv = await allowed("Duo: one helper", invite(lina, fam, { child_ids: [maya] }));
await limited("Duo: a waiting invitation counts", "helpers", invite(lina, fam, { child_ids: [maya] }));
await must(rosa.rpc("accept_invite", { invite_token: hInv.token }));
await limited("Duo: not a second helper", "helpers", invite(lina, fam, { child_ids: [maya] }));
const old = JSON.parse(sql(`insert into public.invites (family_id, created_by, role, child_ids) values ('${fam}', '${lina.uid}', 'viewer', array['${maya}']::uuid[]) returning json_build_object('token', token)`));
await limited("Duo: an older invitation cannot let a second one in", "helpers", nina.rpc("accept_invite", { invite_token: old.token }));
await allowed("a helper's own record is allowed", rosa.from("people").insert({ family_id: fam, full_name: "Rosa", is_self: true }).select("id").single());
ok("and does not take a place in the plan", (await plan(lina)).people_used === 3);

// ---- Family ----
await give(lina, "family");
const adam = (await allowed("Family: a fourth person", person(lina, fam, "Adam"))).id;
ok("Family: covers the partner", (await plan(karim)).plan === "family");
const both = await lina.from("people").insert([1, 2, 3].map((n) => ({ family_id: fam, full_name: `Twin ${n}` }))).select("id");
ok("Family: three at once cannot pass six", both.error?.code === "PT402" && (await plan(lina)).people_used === 4, both);
await allowed("Family: two more fit", lina.from("people").insert([1, 2].map((n) => ({ family_id: fam, full_name: `Twin ${n}` }))).select("id"));
const seat = await must(invite(lina, fam, { role: "editor" }));
ok("a waiting partner invitation uses a place", (await plan(lina)).people_used === 7, await plan(lina));
await must(lina.from("invites").update({ revoked: true }).eq("id", seat.id).select());
ok("Family has the extras, and none of them is an AI one", (await plan(lina)).features.includes("all_visits") && !(await plan(lina)).features.includes("translation"));
await allowed("Family: any number of helpers", invite(lina, fam, { child_ids: [maya] }));

// ---- The plan ends ----
await end(lina);
await limited("it ends: a child's record takes nothing new", "person", lina.from("records").insert({ family_id: fam, person_id: maya, title: "x" }));
await allowed("it ends: a medicine can still be corrected", lina.from("medications").insert({ family_id: fam, person_id: maya, local_name: "Syrup" }));
await allowed("it ends: an old record can still be corrected", lina.from("records").update({ title: "Before, corrected" }).eq("person_id", maya).eq("title", "Before").select());
const ended = await plan(lina);
ok("it ends: back to Free, and she is told which plan ended", ended.plan === "free" && ended.ended?.plan === "family", ended);
ok("it ends: everything is still there", (await must(lina.from("people").select("id"))).length === 5 && (await must(lina.from("records").select("id").eq("person_id", maya))).length === 2);
ok("it ends: a helper keeps reading", (await must(rosa.from("people").select("id").eq("id", maya))).length === 1);
await limited("it ends: no new papers for the child", "person", paper(lina, fam, maya));
if (sql("select to_regclass('public.care_notes') is not null") === "t")
  await limited("it ends: a helper cannot add either", "person", rosa.from("care_notes").insert({ family_id: fam, person_id: maya, kind: "event", title: "x", happened_on: "2026-12-01" }));
await limited("it ends: no new people", "people", person(lina, fam, "x"));
await allowed("it ends: a person can still be deleted", lina.from("people").delete().eq("id", adam).select());
await give(lina, "family", day(-1)).then(() => ok("a plan cannot be given with a past date", false), () => ok("a plan cannot be given with a past date", true));

// ---- One subscription covers one family, whoever pays ----
await give(karim, "duo");
ok("a partner who pays covers the family, starting with himself", (await plan(karim)).plan === "duo" && (await plan(lina)).plan === "duo");
await limited("Duo: he and she are the two", "person", paper(lina, fam, maya));
const [saraFam] = await start(sara, "Sara");
const kInv = await must(invite(sara, saraFam, { role: "editor" }));
await must(karim.rpc("accept_invite", { invite_token: kInv.token }));
ok("one subscription does not spread to a second family", (await plan(sara)).plan === "free");
await end(karim);

// ---- A birth ----
const [ninaFam, ninaMe] = await start(nina, "Nina");
const preg = await must(nina.from("pregnancies").insert({ family_id: ninaFam, person_id: ninaMe, due_date: "2027-01-10" }).select("id").single());
await limited("before the birth, Free has no room for a child", "people", person(nina, ninaFam, "Baby"));
const born = () => must(nina.from("pregnancies").update({ status: "born" }).eq("id", preg.id).select());
await born();
const gift = await plan(nina);
ok("a birth gives three months of Family", gift.plan === "family" && gift.source === "birth" && Math.abs(new Date(gift.active_until) - new Date(day(91))) < 4 * 864e5, gift);
await allowed("so a baby is never refused", person(nina, ninaFam, "Baby"));
await must(nina.from("pregnancies").update({ status: "active" }).eq("id", preg.id).select()); await born();
ok("the same birth does not give it twice", (await plan(nina)).active_until === gift.active_until);

await give(nina, "family", day(200));
ok("Early access is a plan of its own", (await must(boss.rpc("admin_give_plan", { member: sara.uid, new_plan: "early" }))) === null && (await plan(sara)).plan === "early" && (await plan(sara)).max_people === 6 && (await plan(sara)).active_until === null);
await end(sara);
const preg2 = await must(lina.from("pregnancies").insert({ family_id: fam, person_id: me, due_date: "2027-01-10" }).select("id").single());
await give(lina, "family"); await must(lina.from("pregnancies").update({ status: "born" }).eq("id", preg2.id).select()); await end(lina);
ok("someone who already has Family gets no extra gift", (await plan(lina)).plan === "free");

// ---- Messages from the store ----
const store = (c, event_id, at, new_plan, new_status, until) => god.rpc("store_event", { event_id: `${run}-${event_id}`, event_at: day(at), member: c.uid, new_plan, new_status, until });
await must(store(sara, "1", 0, "solo", "active", day(365)));
ok("a payment opens the plan", (await plan(sara)).plan === "solo" && (await plan(sara)).source === "store");
await must(store(sara, "2", 0.01, "solo", "cancelled", day(365)));
ok("cancelling keeps it until the date", (await plan(sara)).plan === "solo" && (await plan(sara)).status === "cancelled");
await must(store(sara, "1", 0, "solo", "active", day(999)));
ok("the same message twice changes nothing", (await plan(sara)).status === "cancelled");
await must(store(sara, "0", -1, "family", "active", day(999)));
ok("an older message that arrives late changes nothing", (await plan(sara)).plan === "solo");
await give(sara, "family"); await must(store(sara, "3", 0.02, "solo", "active", day(365)));
ok("a plan given by hand is not overwritten by the store", (await plan(sara)).plan === "family");
await end(sara);
ok("ending the gift leaves what she paid for", (await plan(sara)).plan === "solo");
await must(store(sara, "p", 0.025, "solo", "payment_problem", day(0.03)));
const late = await plan(sara);
ok("a failed payment keeps the plan open for 16 days", late.plan === "solo" && late.status === "payment_problem" && Math.abs(new Date(late.active_until) - new Date(day(16.025))) < 6e4, late);
await refused("an unknown plan is refused", store(sara, "4", 0.03, "gold", "active", day(1)));

// ---- The admin page ----
const list = await must(boss.rpc("admin_accounts", { search: sara.email }));
ok("admin: finds one account with its plan and counts", list.length === 1 && list[0].plan === "solo" && list[0].people === 1 && list[0].papers === 0 && list[0].source === "store" && list[0].total === 1, list);
const linaRow = (await must(boss.rpc("admin_accounts", { search: lina.email })))[0];
ok("admin: counts are right, and an ended plan shows as ended", linaRow.plan === "free" && linaRow.ended_plan === "family" && linaRow.people === 4 && linaRow.papers === 17 && linaRow.helpers === 1, linaRow);
ok("admin: only these columns, nothing from a record", Object.keys(linaRow).sort().join() === "active_until,email,ended_plan,helpers,joined,name,papers,people,plan,source,started_at,status,total,user_id", Object.keys(linaRow));
ok("admin: filters by plan", (await must(boss.rpc("admin_accounts", { only_plan: "solo" }))).every((a) => a.plan === "solo"));
ok("admin: a % in the search is just a letter", (await must(boss.rpc("admin_accounts", { search: "%" }))).length === 0);
for (const t of ["people", "records", "allergies", "medications", "conditions", "pregnancies"]) ok(`admin: cannot open anyone's ${t}`, !(await must(boss.from(t).select("*"))).length);
const freePlan = (await must(boss.from("plans").select("*").eq("key", "free").single()));
const change = (o = {}) => boss.rpc("admin_change_plan", { which: "free", people: freePlan.max_people, papers: freePlan.max_papers, helpers: freePlan.max_helpers, links: freePlan.max_links, extras: freePlan.features, ...o });
await must(change({ papers: 20 }));
await allowed("admin: a changed limit works at once", paper(lina, fam, me));
await refused("admin: a limit cannot be negative", change({ papers: -1 }));
await refused("admin: a plan needs at least one person", change({ people: 0 }));
await must(change());
const seen = await must(boss.rpc("admin_overview"));
ok("admin: overview counts accounts by plan", seen.limits_on === true && seen.accounts >= 6 && seen.by_plan.solo >= 1, seen);
ok("admin: every change is written down", Number(sql(`select count(*) from private.admin_log where admin_id = '${boss.uid}'`)) >= 10);

// ---- Extras: open or closed for each record, by its plan ----
if (sql("select to_regclass('public.reminders') is not null") === "t") {
  const [tess, aunt, pat] = await Promise.all(["tess", "aunt", "pat"].map(join));
  const [tf, tme] = await start(tess, "Tess");
  await limits(false);
  const adam = (await must(person(tess, tf, "Adam"))).id;
  const today = day(0).slice(0, 10);
  const support = (title, c = tess) => c.from("health_entries").insert({ family_id: tf, person_id: adam, part: "support", area: "Helps", title }).select("id").single();
  const food = () => tess.from("health_entries").insert({ family_id: tf, person_id: adam, part: "food", area: "Reactions", title: "Egg" }).select("id").single();
  const remind = (person_id, c = tess, more = {}) => c.from("reminders").insert({ family_id: tf, person_id, kind: "medicine", title: "Iron", times: ["08:00"], starts_on: today, ...more }).select("id").single();
  const extras = async (pid) => (await plan(tess)).people.find((p) => p.person_id === pid).extras ?? ["not said"];
  await allowed("limits off: a support plan is open", support("Before"));
  ok("limits off: the app hears that every extra is open", (await extras(adam)).length === 12, await extras(adam));
  await limits(true);

  await limited("Free: a child it does not cover gets no support plan", "person", support("No"));
  await limited("Free: nor new reminders", "person", remind(adam));
  await allowed("Free: reminders for yourself are always open", remind(tme));
  ok("Free: the app hears which extras are closed", (await extras(tme)).length === 0 && (await extras(adam)).length === 0);

  await give(tess, "duo");
  const kept = await allowed("Duo: a support plan is open", support("Quiet room"));
  const rings = await allowed("Duo: reminders for a child are open", remind(adam));
  const inv = await must(invite(tess, tf, { child_ids: [adam], child_level: "helper", label: "Aunt" }));
  await must(aunt.rpc("accept_invite", { invite_token: inv.token }));
  await allowed("Duo: a helper can set reminders for the child too", remind(adam, aunt));
  ok("Duo: the app hears that they are open", (await extras(adam)).includes("support_plan") && (await extras(adam)).includes("reminders_others"));

  const duo = await must(boss.from("plans").select("*").eq("key", "duo").single());
  const setExtras = (extras) => must(boss.rpc("admin_change_plan", { which: "duo", people: duo.max_people, papers: duo.max_papers, helpers: duo.max_helpers, links: duo.max_links, extras }));
  await setExtras(duo.features.filter((k) => k !== "support_plan"));
  await limited("admin: an extra that is switched off closes at once", "support_plan", support("No"));
  await allowed("admin: and closes nothing else", food());
  await allowed("admin: reminders were not touched", remind(adam));
  await setExtras(duo.features.filter((k) => k !== "reminders_others"));
  await limited("admin: reminders for others close on their own", "reminders_others", remind(adam));
  await limited("admin: for a helper too", "reminders_others", remind(adam, aunt));
  await allowed("admin: the support plan is open again", support("Again"));
  await setExtras(duo.features);

  await end(tess);
  ok("after a plan ends: the support plan can still be read", (await must(tess.from("health_entries").select("id").eq("part", "support"))).length === 3);
  await allowed("and corrected", tess.from("health_entries").update({ title: "Quiet corner" }).eq("id", kept.id).select("id").single());
  await allowed("and deleted", tess.from("health_entries").delete().eq("id", kept.id).select("id").single());
  await limited("but not added to", "person", support("No"));
  ok("reminders already set are still there", (await must(tess.from("reminders").select("id").eq("person_id", adam))).length === 2);
  await allowed("and can be turned off and on", tess.from("reminders").update({ is_on: false }).eq("id", rings.id).select("id").single());

  // An adult who shares their own record: covered by their own Free plan, so the extra decides
  const [, pme] = await start(pat, "Pat");
  sql(`insert into public.person_access (person_id, user_id, level) values ('${pme}', '${tess.uid}', 'everything')`);
  const pf = sql(`select family_id from public.people where id = '${pme}'`);
  const forPat = () => tess.from("reminders").insert({ family_id: pf, person_id: pme, kind: "medicine", title: "Iron", times: ["08:00"], starts_on: today }).select("id").single();
  await limited("Free: no reminders for another adult", "reminders_others", forPat());
  const stranger = await nina.from("reminders").insert({ family_id: tf, person_id: adam, kind: "medicine", title: "x", times: ["08:00"], starts_on: today });
  ok("a stranger learns nothing about the plan", !!stranger.error && stranger.error.code !== "PT402", stranger.error);
}

// ---- Someone who keeps a family joins a second one: each record stays on the plan of its own family ----
{
  const [dina, ziad] = await Promise.all(["dina", "ziad"].map(join));
  const [df, dme] = await start(dina, "Dina"), [zf] = await start(ziad, "Ziad");
  await give(ziad, "duo");
  const zoe = (await must(person(ziad, zf, "Zoe"))).id;
  const { token } = await must(invite(ziad, zf, { role: "editor", child_ids: [zoe], child_level: "manager" }));
  await allowed("two families: a keeper can accept an invitation", dina.rpc("accept_invite", { invite_token: token }));
  const of = (p, id) => p.people.find((x) => x.person_id === id);
  let p = await plan(dina);
  ok("two families: my own plan is still Free, for one person", p.plan === "free" && p.people_used === 1 && of(p, dme).max_papers === 15, p);
  ok("two families: the child is on the plan of the other family", of(p, zoe).covered && of(p, zoe).max_papers === null && of(p, zoe).extras.includes("support_plan"), p);
  await limited("two families: joining does not open a place in my own", "people", person(dina, df, "Extra"));
  await limited("two families: nor in the other one", "people", person(dina, zf, "Extra"));
  await papers(dina, zf, zoe, 16);
  ok("two families: I add papers under the other plan", of(await plan(dina), zoe).papers === 16);
  await allowed("two families: links follow the child’s plan", link(dina, zf, zoe));
  await allowed("two families: a second one too", link(dina, zf, zoe));
  await end(ziad);
  await give(dina, "family");
  p = await plan(dina);
  ok("two families: my Family plan stays in my family", p.plan === "family" && of(p, dme).covered && !of(p, zoe).covered, p);
  await limited("two families: it does not reopen the other child", "person", paper(dina, zf, zoe));
  await allowed("two families: it opens my own", person(dina, df, "Extra"));
}

// ---- The 30-day bin (0007): a paper counts until it is deleted for good, so putting it back is always possible ----
if (sql("select count(*) from information_schema.columns where table_name = 'records' and column_name = 'deleted_at'") === "1") {
  const [binned] = await must(lina.from("records").select("id").eq("person_id", me).not("file_path", "is", null).limit(1));
  sql(`update public.records set deleted_at = now() where id = '${binned.id}'`);
  await limited("the bin does not make room for more papers", "papers", paper(lina, fam, me));
  sql(`begin; select set_config('request.jwt.claims', '{"sub":"${lina.uid}","role":"authenticated"}', true); update public.records set deleted_at = null where id = '${binned.id}'; commit;`);
  ok("a full account can still take a paper back out of the bin", sql(`select deleted_at is null from public.records where id = '${binned.id}'`) === "t");
}
await limits(false);
await allowed("switched off again: nobody is stopped", paper(lina, fam, maya));
console.log(`${right} right, ${wrong} wrong`);
process.exit(wrong ? 1 : 0);
