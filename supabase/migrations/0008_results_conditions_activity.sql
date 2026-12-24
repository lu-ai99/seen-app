-- SEEN 0008. DRAFT, only on a local test copy. Needs lulu's own yes before it goes on the live database.
-- Goes after 0006 (plans) and 0007 (bin).
--
-- Only adds. Nothing already saved is changed, and nobody loses or gains access to it.
--   * numbers copied by hand from lab papers, to see one test over time
--   * what belongs to a long-term condition: papers, medicines and tests
--   * a doctor's link made of papers picked one by one, for one specialty
--   * the day a medicine was started and stopped, both only if someone writes them
--   * what others in the family did in a child's record, or in the record of someone cared for

begin;

-- ---------- 1. Results over time ----------
create table public.lab_values (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  person_id uuid not null,
  record_id uuid,                                -- the paper it was copied from, if it is kept here
  name text not null check (char_length(name) between 1 and 100),
  printed text not null check (char_length(printed) between 1 and 40),  -- exactly as on the paper, such as "<0,5"
  value numeric,                                 -- the same as a number; empty when it is not a plain number
  unit text check (char_length(unit) <= 40),
  printed_range text check (char_length(printed_range) <= 80),          -- the range on the paper. SEEN never compares the two
  measured_on date not null,
  part text check (part in ('pregnancy', 'after_birth', 'periods', 'pcos', 'sexual_health', 'mental_health', 'notes', 'pictures', 'private')),
  created_at timestamptz not null default now(),
  constraint lab_values_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade,
  -- A paper moved to the right person takes its numbers along. One deleted for good leaves none behind.
  constraint lab_values_same_record foreign key (record_id, person_id, family_id) references public.records (id, person_id, family_id) on delete cascade on update cascade
);
create index on public.lab_values (person_id, measured_on);
create index on public.lab_values (record_id);

-- A medicine with a last day is one that was stopped, so it leaves the emergency card and every page of medicines taken now.
alter table public.medications add column started_on date, add column stopped_on date,
  add constraint medications_days_in_order check (stopped_on >= started_on),
  add constraint medications_stopped_is_not_current check (stopped_on is null or not is_current);

-- ---------- 2. A long-term condition ----------
alter table public.conditions add constraint conditions_id_person unique (id, person_id);
create table public.condition_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  person_id uuid not null,
  condition_id uuid not null,
  record_id uuid,
  medication_id uuid,
  test_name text check (char_length(test_name) between 1 and 100),       -- a test in lab_values, by its name
  created_at timestamptz not null default now(),
  constraint condition_items_one_thing check (num_nonnulls(record_id, medication_id, test_name) = 1),
  constraint condition_items_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade,
  constraint condition_items_same_condition foreign key (condition_id, person_id) references public.conditions (id, person_id) on delete cascade,
  constraint condition_items_same_record foreign key (record_id) references public.records (id) on delete cascade,
  constraint condition_items_same_medicine foreign key (medication_id, person_id) references public.medications (id, person_id) on delete cascade,
  constraint condition_items_once unique nulls not distinct (condition_id, record_id, medication_id, test_name)
);
create index on public.condition_items (person_id);
create index on public.condition_items (record_id);
create index on public.condition_items (medication_id);

-- A paper belongs to a condition of the same person. One that moves to someone else leaves the condition.
create function private.check_condition_paper() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.record_id is not null and not exists (select 1 from public.records r where r.id = new.record_id and r.person_id = new.person_id) then
    raise exception 'That paper cannot be used here' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger check_condition_paper before insert on public.condition_items for each row execute function private.check_condition_paper();
create function private.after_paper_moves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin delete from public.condition_items where record_id = new.id and person_id <> new.person_id; return null; end; $$;
create trigger after_paper_moves after update of person_id on public.records for each row
  when (old.person_id is distinct from new.person_id) execute function private.after_paper_moves();

-- ---------- 3. Row rules for both ----------
do $$ declare t text; begin
  foreach t in array array['lab_values', 'condition_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, delete on public.%I to authenticated', t);
    execute format('create policy "add" on public.%I for insert to authenticated with check (private.can_edit_person(person_id))', t);
    execute format('create policy "delete" on public.%I for delete to authenticated using (private.can_edit_person(person_id))', t);
  end loop;
end $$;
-- A number is never easier to see than the paper it came from, and it leaves with it when that paper is in the bin
create policy "read" on public.lab_values for select to authenticated
  using (private.can_see_row(person_id, private.parts_of(part), array['everything', 'helper'])
    and (record_id is null or exists (select 1 from public.records r where r.id = record_id)));
-- What belongs to a condition is seen by whoever can open both the condition and the thing itself
create policy "read" on public.condition_items for select to authenticated
  using (exists (select 1 from public.conditions c where c.id = condition_id)
    and (record_id is null or exists (select 1 from public.records r where r.id = record_id))
    and (medication_id is null or exists (select 1 from public.medications m where m.id = medication_id))
    and (test_name is null or private.can_edit_person(person_id)
      or exists (select 1 from public.lab_values v where v.person_id = condition_items.person_id and lower(v.name) = lower(test_name))));

create trigger limit_extras before insert on public.lab_values for each row execute function private.limit_extras('results_over_time');
create trigger limit_extras before insert on public.condition_items for each row execute function private.limit_extras('long_condition');

-- ---------- 4. A link made of picked papers ----------
alter table public.share_links
  add column record_ids uuid[] check (cardinality(record_ids) between 1 and 50 and array_position(record_ids, null) is null),
  add column specialty text check (char_length(specialty) <= 60),
  add constraint share_links_picked_for_a_doctor check (record_ids is null or kind = 'summary');
create trigger limit_extras before insert on public.share_links for each row when (new.record_ids is not null) execute function private.limit_extras('specialty_page');

-- Picking a private paper adds that one paper, and no other private thing. The parts it has now are written down here,
-- so a paper that is marked private later leaves the link.
create function private.check_picked_papers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.can_edit_person(new.person_id) then return new; end if;  -- the row rules refuse it
  if (select count(*) from public.records r where r.id = any (new.record_ids) and r.person_id = new.person_id and r.deleted_at is null) <> cardinality(new.record_ids) then
    raise exception 'That paper cannot be used here' using errcode = '42501';
  end if;
  new.parts := coalesce((select array_agg(distinct x) from public.records r cross join lateral unnest(private.parts_of(r.part, r.specialty, r.pregnancy_id)) x
    where r.id = any (new.record_ids)), '{}');
  return new;
end; $$;
create trigger check_picked_papers before insert on public.share_links for each row when (new.record_ids is not null) execute function private.check_picked_papers();

create function private.picked_papers(link public.share_links)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', r.type, 'title', r.title, 'record_date', r.record_date, 'country', r.country, 'provider', r.provider, 'notes', r.notes, 'specialty', r.specialty)
      order by r.record_date desc nulls last), '[]')
  from public.records r where r.id = any (link.record_ids) and r.person_id = link.person_id and r.deleted_at is null
    and private.parts_of(r.part, r.specialty, r.pregnancy_id) <@ link.parts;
$$;

-- The same function as in 0004, with the picked papers added
create or replace function public.get_shared_summary(share_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare link public.share_links%rowtype; page jsonb;
begin
  -- A link also ends when the person who made it can no longer manage that record
  select s.* into link from public.share_links s join public.people p on p.id = s.person_id
   where s.token = share_token and not s.revoked and s.expires_at > now()
     and (p.owner_user_id = s.created_by or (p.owner_user_id is null and exists (
       select 1 from public.person_access a where a.person_id = p.id and a.user_id = s.created_by and a.level = 'manager')));
  if not found then return null; end if;
  if link.kind = 'emergency' then
    page := private.page_for(link.person_id, array['allergies', 'medicines', 'conditions', 'contact'], link.parts) - 'records';
    select jsonb_set(page, '{person}', page -> 'person' || jsonb_build_object('blood_type', p.blood_type, 'emergency_notes', p.emergency_notes))
      into page from public.people p where p.id = link.person_id;
  elsif link.record_ids is not null then
    -- Only the papers were picked by name, so private medicines and conditions stay off
    page := private.page_for(link.person_id, link.sections, '{}') || jsonb_build_object('records', private.picked_papers(link), 'picked_for', coalesce(link.specialty, ''));
  else
    page := private.page_for(link.person_id, link.sections, link.parts);
  end if;
  return page || jsonb_build_object('kind', link.kind, 'expires_at', link.expires_at);
end; $$;

-- ---------- 5. Family activity ----------
-- Only for a child, or someone cared for, and only for those who look after them. An adult's own record is never written
-- down here at all, not even that something happened in it.
create table public.activity (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.people(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  what text not null,
  item_id uuid,                                  -- to look up the name of the thing. The name itself is not copied here
  at timestamptz not null default now()
);
create index on public.activity (person_id, at desc);
create index on public.activity (actor_id);
alter table public.profiles add column activity_seen_at timestamptz;

create function private.extra_is_open(pid uuid, extra text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.limits_on() or exists (select 1 from public.plans p where p.key = private.person_plan(pid) and extra = any (p.features));
$$;
alter table public.activity enable row level security;
revoke all on public.activity from anon, authenticated;
grant select on public.activity to authenticated;
create policy "read" on public.activity for select to authenticated
  using (private.can_edit_person(person_id) and private.extra_is_open(person_id, 'family_activity'));

create function private.write_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare row_is jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end; pid uuid := (row_is ->> 'person_id')::uuid; did text := tg_argv[0]; maker uuid;
begin
  if auth.uid() is null then return null; end if;
  -- Nothing is found when the whole record is being deleted, and then nothing is written
  select p.created_by into maker from public.people p where p.id = pid and p.owner_user_id is null;
  if not found then return null; end if;
  if did = 'entry' then did := row_is ->> 'part'; end if;
  if did like 'access%' then
    if did = 'access' and row_is ->> 'user_id' = maker::text and row_is ->> 'level' = 'manager' then return null; end if;  -- the record has just been made
    row_is := jsonb_build_object('id', row_is -> 'user_id');
  end if;
  insert into public.activity (person_id, actor_id, what, item_id) values (pid,
    (select u.id from auth.users u where u.id = auth.uid()),  -- empty while an account is being deleted
    did, (row_is ->> 'id')::uuid);
  delete from public.activity where person_id = pid and at < now() - interval '90 days';
  return null;
end; $$;
do $$ declare x record; begin
  for x in select * from (values
    ('records', 'insert', 'record'), ('care_notes', 'insert', 'note'), ('health_entries', 'insert', 'entry'), ('growth_measurements', 'insert', 'growth'),
    ('lab_values', 'insert', 'result'), ('health_pictures', 'insert', 'picture'), ('share_links', 'insert', 'link'),
    ('medications', 'insert', 'medicine'), ('medications', 'delete', 'medicine_gone'), ('allergies', 'insert', 'allergy'), ('allergies', 'delete', 'allergy_gone'),
    ('conditions', 'insert', 'condition'), ('conditions', 'delete', 'condition_gone'), ('person_access', 'insert', 'access'), ('person_access', 'delete', 'access_gone')) as v (tab, op, did)
  loop
    execute format('create trigger write_activity_%s after %s on public.%I for each row execute function private.write_activity(%L)', x.op, x.op, x.tab, x.did);
  end loop;
end $$;
create trigger write_activity_stop after update of is_current on public.medications for each row
  when (old.is_current and not new.is_current) execute function private.write_activity('medicine_stopped');
create trigger write_activity_bin after update of deleted_at on public.records for each row
  when (old.deleted_at is null and new.deleted_at is not null) execute function private.write_activity('record_gone');
create trigger write_activity_back after update of deleted_at on public.records for each row
  when (old.deleted_at is not null and new.deleted_at is null) execute function private.write_activity('record_back');

-- ---------- 6. Who may call what ----------
revoke execute on function private.check_condition_paper(), private.after_paper_moves(), private.check_picked_papers(), private.picked_papers(public.share_links),
  private.write_activity(), private.extra_is_open(uuid, text) from public, anon, authenticated;
grant execute on function private.extra_is_open(uuid, text) to authenticated;

commit;
