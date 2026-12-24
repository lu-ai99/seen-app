-- SEEN plans: what each plan includes, who is on which plan, and the limits.
--
-- The database decides, so changing the app cannot get round a limit.
--   * A plan covers one family: the payer's own record first, then the keeper's, then children and
--     people cared for (oldest first), then other adults. Helpers never take a place.
--   * An adult can always keep a record of their own. If the family's plan has no room, it is on Free.
--   * A limit only ever stops ADDING. Reading, downloading, correcting and deleting never stop,
--     and neither do allergies, medicines, conditions and the emergency card.
--   * An extra (a support plan, reminders for someone else) is open when the plan of that person's record includes it.
--     Closed means nothing new. What is there can be read, corrected and deleted, and reminders already set keep working.
--   * A paper in the bin still counts until it is deleted for good, so it can always be put back.
--   * Limits start switched OFF. They do nothing until an admin turns them on.
-- Refusals use the code PT402, with the reason in "details": people, person, papers, helpers, links, or the key of an extra.
--
-- After running this, make someone an admin by hand (never through the app):
--   insert into private.admins (user_id) select id from auth.users where email = '...';

begin;

-- Run it after 0005, so its new tables are covered too. 0007 may come before or after; on the live database it came first.

-- ---------- 1. Tables ----------
create table public.plans (
  key text primary key check (key ~ '^[a-z]{2,20}$'),
  name text not null,
  position int not null unique,             -- a higher plan has a higher number
  -- An empty limit means "no limit"
  max_people int check (max_people >= 1),
  max_papers int check (max_papers >= 0),   -- photos or PDFs, for each person
  max_helpers int check (max_helpers >= 0),
  max_links int check (max_links >= 0),     -- doctor's links open at the same time, for each person
  features text[] not null default '{}'     -- extras that are simply on or off
);
comment on table public.plans is 'What each plan includes. Prices live in the App Store and Google Play.';
insert into public.plans (key, name, position, max_people, max_papers, max_helpers, max_links) values
  ('free',   'Free',         0, 1, 15,   0,    1),
  ('solo',   'Solo',         1, 1, null, 0,    null),
  ('duo',    'Duo',          2, 2, null, 1,    null),
  ('family', 'Family',       3, 6, null, null, null),
  ('early',  'Early access', 4, 6, null, null, null);  -- for the first families, given by hand, never sold
-- The keys are the ones in the plan list. Extras that need the AI are left out until it exists.
update public.plans set features = array['forward_email', 'results_over_time', 'travel_card', 'vaccine_form', 'specialty_page', 'long_condition', 'calendar_sync'] where key <> 'free';
update public.plans set features = features || array['handover_18', 'support_plan', 'reminders_others', 'family_activity'] where key in ('duo', 'family', 'early');
update public.plans set features = features || array['all_visits'] where key in ('family', 'early');

-- One row for each way of getting a plan, so a payment never wipes out a gift, or the other way round
create table public.subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('store', 'admin', 'birth')),
  plan text not null references public.plans(key) check (plan <> 'free'),
  status text not null default 'active' check (status in ('active', 'cancelled', 'payment_problem')),
  started_at timestamptz not null default now(),
  active_until timestamptz,                 -- empty: until someone ends it
  updated_at timestamptz not null default now(),
  primary key (user_id, source),
  check (active_until is not null or source = 'admin')
);

alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
revoke all on public.plans, public.subscriptions from anon, authenticated;
grant select on public.plans, public.subscriptions to authenticated;  -- changed only by the functions below
create policy "read" on public.plans for select to authenticated using (true);
create policy "read own" on public.subscriptions for select to authenticated using (user_id = auth.uid());

create table private.admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table private.plan_settings (one boolean primary key default true check (one), limits_on boolean not null default false);
insert into private.plan_settings default values;
create table private.admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  at timestamptz not null default now(),
  action text not null,
  details jsonb not null default '{}'
);
create table private.store_events (event_id text primary key, user_id uuid references auth.users(id) on delete cascade, event_at timestamptz not null, received_at timestamptz not null default now());
revoke all on private.admins, private.plan_settings, private.admin_log, private.store_events from public, anon, authenticated;

-- ---------- 2. Which plan is it? ----------
create function private.limits_on() returns boolean
language sql stable security definer set search_path = '' as $$ select limits_on from private.plan_settings; $$;

-- Someone's best running subscription, or nothing
create function private.best_subscription(uid uuid) returns setof public.subscriptions
language sql stable security definer set search_path = '' as $$
  select s.* from public.subscriptions s join public.plans p on p.key = s.plan
  where s.user_id = uid and (s.active_until is null or s.active_until > now())
  order by p.position desc, s.active_until desc nulls first limit 1;
$$;

-- The one family a person's subscription covers: the one they keep, else the first they joined as a parent or partner
create function private.home_family(uid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select family_id from public.family_memberships where user_id = uid and role in ('keeper', 'editor')
  order by (role = 'keeper') desc, created_at, family_id limit 1;
$$;

-- Whose subscription the family uses. A partner's Solo is theirs alone, so it is not used for the family.
create function private.family_payer(fid uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.user_id from public.family_memberships m
  cross join lateral private.best_subscription(m.user_id) s
  join public.plans p on p.key = s.plan
  where m.family_id = fid and m.role in ('keeper', 'editor') and private.home_family(m.user_id) = fid
    and (m.role = 'keeper' or p.max_people is null or p.max_people > 1)
  order by p.position desc, (m.role = 'keeper') desc, m.created_at, m.user_id limit 1;
$$;

create function private.family_plan(fid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.plan from private.best_subscription(private.family_payer(fid)) s), 'free');
$$;

-- The people who take a place in the family's plan, in the order they are covered.
-- Left out: a helper's own record, and an adult who pays for a plan of their own.
create function private.plan_places(fid uuid) returns table (person_id uuid, place bigint)
language sql stable security definer set search_path = '' as $$
  with payer as (select private.family_payer(fid) as id)
  select p.id, row_number() over (order by
      coalesce(p.owner_user_id = payer.id, false) desc, coalesce(m.role = 'keeper', false) desc, (p.owner_user_id is null) desc, p.created_at, p.id)
  from public.people p cross join payer
  left join public.family_memberships m on m.family_id = p.family_id and m.user_id = p.owner_user_id
  where p.family_id = fid and (p.owner_user_id is null or (m.role in ('keeper', 'editor')
    and (p.owner_user_id is not distinct from payer.id or not exists (select 1 from private.best_subscription(p.owner_user_id)))));
$$;

-- The plan one person's record is on. Empty for a child or someone cared for whom the family's plan has no room for.
create function private.person_plan(pid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select (
    select pl.key from public.plans pl
    where pl.key in (
      case when p.owner_user_id is not null then 'free' end,
      (select s.plan from private.best_subscription(p.owner_user_id) s),
      (select f.key from public.plans f where f.key = private.family_plan(p.family_id)
        and exists (select 1 from private.plan_places(p.family_id) x where x.person_id = p.id and (f.max_people is null or x.place <= f.max_people))))
    order by pl.position desc limit 1)
  from public.people p where p.id = pid;
$$;

-- An invitation to a partner that is still waiting uses a place too
create function private.places_used(fid uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select (select count(*) from private.plan_places(fid)) + (select count(*) from public.invites
    where family_id = fid and role = 'editor' and not revoked and accepted_at is null and expires_at > now());
$$;

create function private.helpers_in(fid uuid) returns table (user_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct a.user_id from public.person_access a join public.people p on p.id = a.person_id where p.family_id = fid and a.level = 'helper';
$$;

-- One paper is one record with a photo or PDF, however many photos it has. Leaves out the record being saved.
create function private.count_papers(pid uuid, besides uuid default null) returns bigint
language plpgsql stable security definer set search_path = '' as $$
begin
  if to_regclass('public.record_papers') is null then  -- the extra photos of a paper, from 0005
    return (select count(*) from public.records r where r.person_id = pid and r.id is distinct from besides and r.file_path is not null);
  end if;
  return (select count(*) from public.records r where r.person_id = pid and r.id is distinct from besides
    and (r.file_path is not null or exists (select 1 from public.record_papers x where x.record_id = r.id)));
end; $$;

-- ---------- 3. The limits ----------
create function private.over_limit(reason text, message text) returns void
language plpgsql set search_path = '' as $$
begin raise exception using errcode = 'PT402', message = message, detail = reason; end; $$;

-- Two things added at the same moment are counted one after the other
create function private.count_one_at_a_time(id uuid) returns void
language sql set search_path = '' as $$ select pg_advisory_xact_lock(hashtextextended('seen plan ' || id::text, 0)); $$;

-- In every check: somebody who may not add here is left to the row rules, so a refusal never tells them about the plan

create function private.limit_people() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pl public.plans%rowtype;
begin
  if auth.uid() is null or new.owner_user_id is not null or new.is_self or not private.limits_on() or not private.can_edit_family(new.family_id) then return new; end if;
  perform private.count_one_at_a_time(new.family_id);
  select * into pl from public.plans where key = private.family_plan(new.family_id);
  if private.places_used(new.family_id) >= pl.max_people then
    perform private.over_limit('people', format('The %s plan has no room for another person', pl.name));
  end if;
  return new;
end; $$;
create trigger limit_people before insert on public.people for each row execute function private.limit_people();

create function private.limit_papers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pl public.plans%rowtype;
begin
  if auth.uid() is null or not private.limits_on() then return new; end if;
  if tg_op = 'UPDATE' and new.person_id = old.person_id and (new.file_path is null or old.file_path is not null) then return new; end if;
  if not private.can_edit_person(new.person_id) then return new; end if;
  perform private.count_one_at_a_time(new.person_id);
  select * into pl from public.plans where key = private.person_plan(new.person_id);
  if not found then perform private.over_limit('person', 'This plan does not cover this person, so nothing new can be added'); end if;
  if new.file_path is not null and private.count_papers(new.person_id, new.id) >= pl.max_papers then
    perform private.over_limit('papers', format('The %s plan has no room for another paper', pl.name));
  end if;
  return new;
end; $$;
create trigger limit_papers before insert or update of file_path, person_id on public.records for each row execute function private.limit_papers();

-- Everything else that is added to a record, for a child or someone cared for whom the plan does not cover
create function private.limit_uncovered() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and private.limits_on() and (private.can_edit_person(new.person_id) or private.shared_level(new.person_id) = 'helper')
    and private.person_plan(new.person_id) is null then
    perform private.over_limit('person', 'This plan does not cover this person, so nothing new can be added');
  end if;
  return new;
end; $$;
-- An extra photo on a record that had none makes it a paper
create function private.limit_extra_papers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pl public.plans%rowtype;
begin
  if auth.uid() is null or not private.limits_on() or not private.can_edit_person(new.person_id) then return new; end if;
  perform private.count_one_at_a_time(new.person_id);
  select * into pl from public.plans where key = private.person_plan(new.person_id);
  if private.count_papers(new.person_id, new.record_id) >= pl.max_papers
     and not exists (select 1 from public.records where id = new.record_id and file_path is not null)
     and not exists (select 1 from public.record_papers where record_id = new.record_id) then
    perform private.over_limit('papers', format('The %s plan has no room for another paper', pl.name));
  end if;
  return new;
end; $$;
do $$ declare t text; begin
  if to_regclass('public.record_papers') is not null then
    create trigger limit_extra_papers before insert on public.record_papers for each row execute function private.limit_extra_papers();
  end if;
  -- The last four come from 0005
  foreach t in array array['growth_measurements', 'record_papers', 'care_notes', 'health_pictures', 'health_entries'] loop
    if to_regclass('public.' || t) is not null then
      execute format('create trigger limit_uncovered before insert on public.%I for each row execute function private.limit_uncovered()', t);
    end if;
  end loop;
end $$;

-- Extras that are open or closed. Each one that gets built needs a line here, with its key from public.plans.features.
create function private.limit_extras() returns trigger
language plpgsql security definer set search_path = '' as $$
declare extra text := tg_argv[0]; pl public.plans%rowtype;
begin
  if auth.uid() is null or not private.limits_on() then return new; end if;
  if extra = 'reminders_others' then  -- your own are open on every plan
    if private.owns_person(new.person_id) or not private.can_see_person(new.person_id) then return new; end if;
  elsif not private.can_edit_person(new.person_id) then return new; end if;
  select * into pl from public.plans where key = private.person_plan(new.person_id);
  if not found then perform private.over_limit('person', 'This plan does not cover this person, so nothing new can be added'); end if;
  if not extra = any (pl.features) then perform private.over_limit(extra, format('The %s plan does not include this', pl.name)); end if;
  return new;
end; $$;
do $$ begin  -- both tables come from 0005
  if to_regclass('public.health_entries') is not null then
    create trigger limit_extras before insert on public.health_entries for each row when (new.part = 'support') execute function private.limit_extras('support_plan');
  end if;
  if to_regclass('public.reminders') is not null then
    create trigger limit_extras before insert on public.reminders for each row execute function private.limit_extras('reminders_others');
  end if;
end $$;

create function private.limit_links() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pl public.plans%rowtype;
begin
  if auth.uid() is null or new.kind <> 'summary' or not private.limits_on() or not private.can_edit_person(new.person_id) then return new; end if;
  perform private.count_one_at_a_time(new.person_id);
  select * into pl from public.plans where key = coalesce(private.person_plan(new.person_id), 'free');
  if (select count(*) from public.share_links where person_id = new.person_id and kind = 'summary' and not revoked and expires_at > now()) >= pl.max_links then
    perform private.over_limit('links', format('The %s plan has no room for another open link', pl.name));
  end if;
  return new;
end; $$;
create trigger limit_links before insert on public.share_links for each row execute function private.limit_links();

-- Helpers are checked when they are invited, and again when they come in
create function private.limit_helper_invites() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pl public.plans%rowtype;
begin
  if auth.uid() is null or new.child_level <> 'helper' or cardinality(new.child_ids) = 0 or not private.limits_on() or not private.can_edit_family(new.family_id) then return new; end if;
  perform private.count_one_at_a_time(new.family_id);
  select * into pl from public.plans where key = private.family_plan(new.family_id);
  if (select count(*) from private.helpers_in(new.family_id)) + (select count(*) from public.invites i where i.family_id = new.family_id
      and i.child_level = 'helper' and cardinality(i.child_ids) > 0 and not i.revoked and i.accepted_at is null and i.expires_at > now()) >= pl.max_helpers then
    perform private.over_limit('helpers', format('The %s plan has no room for another helper', pl.name));
  end if;
  return new;
end; $$;
create trigger limit_helper_invites before insert on public.invites for each row execute function private.limit_helper_invites();

create function private.limit_helpers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare fid uuid; pl public.plans%rowtype;
begin
  if auth.uid() is null or new.level <> 'helper' or not private.limits_on() then return new; end if;
  select family_id into fid from public.people where id = new.person_id;
  perform private.count_one_at_a_time(fid);
  if new.user_id in (select h.user_id from private.helpers_in(fid) h) then return new; end if;  -- one helper, another child
  select * into pl from public.plans where key = private.family_plan(fid);
  if (select count(*) from private.helpers_in(fid)) >= pl.max_helpers then
    perform private.over_limit('helpers', format('The %s plan has no room for another helper', pl.name));
  end if;
  return new;
end; $$;
create trigger limit_helpers before insert on public.person_access for each row execute function private.limit_helpers();

-- One family for each account, or a second family would double what a plan gives
create function private.keep_one_family() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'keeper' then
    perform private.count_one_at_a_time(new.user_id);
    if exists (select 1 from public.family_memberships where user_id = new.user_id and role = 'keeper' and family_id <> new.family_id) then
      raise exception 'This account already keeps a family';
    end if;
  end if;
  return new;
end; $$;
create trigger keep_one_family before insert or update of role on public.family_memberships for each row execute function private.keep_one_family();

-- ---------- 4. Three months of Family after a birth ----------
-- It starts the moment the pregnancy is closed with a birth, before the baby is added, so a baby is never refused
create function private.birth_gift() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and private.limits_on() and not exists (select 1 from public.people p
      cross join lateral private.best_subscription(coalesce(p.owner_user_id, auth.uid())) b where p.id = new.person_id and b.plan in ('family', 'early')) then
    insert into public.subscriptions as s (user_id, source, plan, active_until)
      select coalesce(p.owner_user_id, auth.uid()), 'birth', 'family', now() + interval '3 months' from public.people p where p.id = new.person_id
      on conflict (user_id, source) do update set started_at = now(), active_until = excluded.active_until, updated_at = now()
        where s.started_at < now() - interval '9 months';  -- once for each birth
  end if;
  return null;
end; $$;
create trigger birth_gift after update of status on public.pregnancies for each row
  when (old.status = 'active' and new.status = 'born') execute function private.birth_gift();

-- ---------- 5. "My plan", for the app ----------
create function public.my_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); fid uuid; mine public.people%rowtype; from_family boolean; pl public.plans%rowtype; sub public.subscriptions%rowtype;
begin
  if me is null then return null; end if;
  select * into mine from public.people where owner_user_id = me;
  fid := coalesce(private.home_family(me), mine.family_id);
  from_family := exists (select 1 from public.family_memberships where family_id = fid and user_id = me and role in ('keeper', 'editor'));
  select * into pl from public.plans where key = coalesce(private.person_plan(mine.id), case when from_family then private.family_plan(fid) end, 'free');
  -- Dates are shown only to the person whose subscription it is
  select * into sub from private.best_subscription(me) where plan = pl.key;
  return jsonb_build_object(
    'limits_on', private.limits_on(), 'plan', pl.key, 'name', pl.name, 'source', sub.source, 'status', sub.status, 'active_until', sub.active_until,
    'ended', case when pl.key = 'free' then (select jsonb_build_object('plan', p.key, 'name', p.name, 'on', s.active_until)
      from public.subscriptions s join public.plans p on p.key = s.plan where s.user_id = me order by s.active_until desc limit 1) end,
    'max_people', pl.max_people, 'max_papers', pl.max_papers, 'max_helpers', pl.max_helpers, 'max_links', pl.max_links,
    -- While limits are off, every extra is open
    'features', (select to_jsonb(p.features) from public.plans p where p.key = case when private.limits_on() then pl.key else 'early' end),
    'people_used', case when from_family then private.places_used(fid) else 1 end,
    'helpers_used', case when from_family then (select count(*) from private.helpers_in(fid)) else 0 end,
    -- Only people whose record the caller looks after
    'people', coalesce((select jsonb_agg(jsonb_build_object('person_id', x.id, 'covered', x.plan is not null, 'papers', x.papers,
        'max_papers', (select p.max_papers from public.plans p where p.key = x.plan),
        'extras', coalesce((select to_jsonb(p.features) from public.plans p where p.key = case when private.limits_on() then x.plan else 'early' end), '[]')) order by x.created_at)
      from (select p.id, p.created_at, private.person_plan(p.id) as plan,
          private.count_papers(p.id) as papers
        from public.people p where private.can_edit_person(p.id)) x), '[]'));
end; $$;

-- ---------- 6. For the admin page: plans and counts, never what is in a record ----------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from private.admins where user_id = auth.uid()); $$;

create function private.admin_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin if not public.is_admin() then raise exception 'Only for admins' using errcode = '42501'; end if; end; $$;

create function private.write_down(action text, details jsonb) returns void
language sql security definer set search_path = '' as $$ insert into private.admin_log (admin_id, action, details) values (auth.uid(), action, details); $$;

create function public.admin_accounts(search text default null, only_plan text default null, page int default 0)
returns table (user_id uuid, name text, email text, joined timestamptz, plan text, source text, status text, started_at timestamptz, active_until timestamptz, ended_plan text,
  people bigint, papers bigint, helpers bigint, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform private.admin_only();
  return query
  with chosen as (
    select u.id, pr.display_name, u.email::text as email, u.created_at, coalesce(s.plan, 'free') as plan, s.source, s.status, s.started_at, s.active_until, count(*) over () as total
    from auth.users u left join public.profiles pr on pr.user_id = u.id left join lateral private.best_subscription(u.id) s on true
    where (coalesce(search, '') = '' or strpos(lower(coalesce(pr.display_name, '') || ' ' || coalesce(u.email, '')), lower(search)) > 0)
      and (coalesce(only_plan, '') = '' or coalesce(s.plan, 'free') = only_plan)
    order by u.created_at desc, u.id limit 50 offset greatest(coalesce(page, 0), 0) * 50)
  select c.id, c.display_name, c.email, c.created_at, c.plan, c.source, c.status, c.started_at, c.active_until,
    case when c.source is null then (select s.plan from public.subscriptions s where s.user_id = c.id order by s.active_until desc limit 1) end,
    cardinality(kept.ids)::bigint, (select coalesce(sum(private.count_papers(k)), 0)::bigint from unnest(kept.ids) k),
    (select count(distinct a.user_id) from public.person_access a where a.person_id = any (kept.ids) and a.level = 'helper'), c.total
  from chosen c
  cross join lateral (select array(select p.id from public.people p left join public.person_access a on a.person_id = p.id and a.user_id = c.id and a.level = 'manager'
      where p.owner_user_id = c.id or (p.owner_user_id is null and a.user_id is not null)) as ids) kept
  order by c.created_at desc, c.id;
end; $$;

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.admin_only();
  return jsonb_build_object('limits_on', private.limits_on(), 'accounts', (select count(*) from auth.users),
    'by_plan', (select jsonb_object_agg(p.key, (select count(*) from auth.users u left join lateral private.best_subscription(u.id) s on true where coalesce(s.plan, 'free') = p.key))
      from public.plans p));
end; $$;

create function public.admin_give_plan(member uuid, new_plan text, until timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  if until <= now() then raise exception 'Choose a day in the future'; end if;
  insert into public.subscriptions (user_id, source, plan, active_until) values (member, 'admin', new_plan, until)
    on conflict (user_id, source) do update set plan = excluded.plan, status = 'active', started_at = now(), active_until = excluded.active_until, updated_at = now();
  perform private.write_down('give plan', jsonb_build_object('member', member, 'plan', new_plan, 'until', until));
end; $$;

-- Ends what was given for free. Something paid for is ended in the App Store or Google Play.
create function public.admin_end_plan(member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  update public.subscriptions set active_until = now(), updated_at = now()
    where user_id = member and source <> 'store' and (active_until is null or active_until > now());
  perform private.write_down('end plan', jsonb_build_object('member', member));
end; $$;

create function public.admin_change_plan(which text, people int, papers int, helpers int, links int, extras text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare before public.plans%rowtype;
begin
  perform private.admin_only();
  select * into before from public.plans where key = which for update;
  if not found then raise exception 'There is no such plan'; end if;
  update public.plans set max_people = people, max_papers = papers, max_helpers = helpers, max_links = links, features = coalesce(extras, '{}') where key = which;
  perform private.write_down('change plan', jsonb_build_object('before', to_jsonb(before), 'after', (select to_jsonb(p) from public.plans p where p.key = which)));
end; $$;

create function public.admin_set_limits(turned_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.admin_only();
  update private.plan_settings set limits_on = turned_on where one;
  perform private.write_down('limits', jsonb_build_object('on', turned_on));
end; $$;

-- ---------- 7. The place for messages from the App Store and Google Play ----------
-- RevenueCat will send each message to a small server function. That function checks the sender, turns the
-- store's product into a plan, and calls this. Only the server's own key can call it, never an app.
create function public.store_event(event_id text, event_at timestamptz, member uuid, new_plan text, new_status text, until timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
begin
  -- After a failed payment the plan stays open for 16 days while the store tries again
  if new_status = 'payment_problem' then until := greatest(until, event_at + interval '16 days'); end if;
  perform private.count_one_at_a_time(member);
  -- The same message can arrive twice, and an old one can arrive late
  if exists (select 1 from private.store_events e where e.event_id = event_id or (e.user_id = member and e.event_at > event_at)) then return false; end if;
  insert into private.store_events (event_id, user_id, event_at) values (event_id, member, event_at);
  insert into public.subscriptions (user_id, source, plan, status, active_until) values (member, 'store', new_plan, new_status, until)
    on conflict (user_id, source) do update set plan = excluded.plan, status = excluded.status, active_until = excluded.active_until, updated_at = now();
  return true;
end; $$;

-- ---------- 8. Who may call what ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname in ('limits_on', 'best_subscription', 'home_family', 'family_payer', 'family_plan', 'plan_places', 'places_used', 'person_plan', 'count_papers', 'helpers_in',
        'over_limit', 'count_one_at_a_time', 'limit_people', 'limit_papers', 'limit_uncovered', 'limit_extra_papers', 'limit_extras', 'limit_links', 'limit_helper_invites', 'limit_helpers', 'keep_one_family', 'birth_gift', 'admin_only', 'write_down'))
       or (n.nspname = 'public' and p.proname in ('my_plan', 'is_admin', 'admin_accounts', 'admin_overview', 'admin_give_plan', 'admin_end_plan', 'admin_change_plan', 'admin_set_limits', 'store_event'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' and f.proname <> 'store_event' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
grant execute on function public.store_event(text, timestamptz, uuid, text, text, timestamptz) to service_role;

commit;
