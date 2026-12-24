-- SEEN 0005: DRAFT. NOT RUN ANYWHERE YET. Goes to the live database only with lulu's own yes.
--
-- Only adds. No table, column or row is removed, and nobody loses or gains access to anything already saved.
--   * a plain "private" mark for records, medicines and conditions
--   * more than one photo for one paper (records.file_path stays the first)
--   * notes, health pictures, periods, and short entries about women's health, food and support
--   * details kept apart from the card: insurance number, height, weight, how a parent agreed
--   * the time of a visit, and reminders for medicines and visits
--   * which women's health parts are switched on, which only their owner can read
-- Nothing new appears on a page, a card or a link, with one choice: a parent can switch a child's support plan on
-- for a link, by adding 'support' to its sections. It is off unless they do.
-- Not here: plans and subscriptions (0006), account deletion and the 30-day bin (0007).

begin;

-- ---------- 1. A plain "private" ----------
-- private.parts_of() already returns whatever is in "part", so every rule and page that hides a private part hides this too.
-- Invitations are left out on purpose: "private" is shared afterwards, by name, with share_my_record().
do $$ declare c record; begin
  for c in select * from (values
    ('records', 'records_part_check', 'part in (%s)'),
    ('medications', 'medications_part_check', 'part in (%s)'),
    ('conditions', 'conditions_part_check', 'part in (%s)'),
    ('person_access', 'person_access_parts_check', 'parts <@ array[%s]'),
    ('share_links', 'share_links_parts_check', 'parts <@ array[%s]')) as x (tab, con, rule)
  loop
    execute format('alter table public.%I drop constraint %I, add constraint %I check (%s)', c.tab, c.con, c.con,
      format(c.rule, $p$'pregnancy', 'after_birth', 'periods', 'pcos', 'sexual_health', 'mental_health', 'notes', 'pictures', 'private'$p$));
  end loop;
end $$;

-- ---------- 2. New tables ----------
alter table public.records     add constraint records_id_person_family unique (id, person_id, family_id);
alter table public.records     add constraint records_id_person unique (id, person_id);
alter table public.medications add constraint medications_id_person unique (id, person_id);

-- The second photo of a paper and the ones after it. The first stays in records.file_path.
create table public.record_papers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  person_id uuid not null,
  record_id uuid not null,
  file_path text not null unique,
  position smallint not null default 2 check (position between 2 and 50),
  created_at timestamptz not null default now(),
  constraint record_papers_same_record foreign key (record_id, person_id, family_id)
    references public.records (id, person_id, family_id) on delete cascade on update cascade
);
create index on public.record_papers (record_id, position);

create table public.care_notes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  person_id uuid not null,
  kind text not null check (kind in ('medicine', 'event')),
  title text not null check (char_length(title) between 1 and 200),
  amount text,                                   -- for a medicine, as typed
  detail text,
  happened_on date not null,
  happened_at time,
  after_what text,                               -- "it happened after ...", in the writer's words
  is_private boolean not null default false,     -- hidden from a helper, and from anyone the notes were shared with
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  author_name text,                              -- filled in by the database, so nobody can sign as someone else
  created_at timestamptz not null default now(),
  constraint care_notes_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade
);
create index on public.care_notes (person_id, happened_on desc);

create table public.health_pictures (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  person_id uuid not null,
  file_path text not null unique,
  title text not null default 'Health picture' check (char_length(title) between 1 and 200),
  taken_on date,
  created_at timestamptz not null default now(),
  constraint health_pictures_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade
);
create index on public.health_pictures (person_id);

create table public.periods (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  person_id uuid not null,
  started_on date not null,
  ended_on date check (ended_on >= started_on),
  flow text,
  pain text,
  feeling text,
  created_at timestamptz not null default now(),
  constraint periods_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade
);
create index on public.periods (person_id, started_on desc);

-- "area" is the heading an entry sits under. For the support plan: Helps, Avoid, Then, Goals, Therapies, Assessments, Equipment.
create table public.health_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  person_id uuid not null,
  part text not null check (part in ('pcos', 'sexual_health', 'after_birth', 'food', 'support')),
  area text not null check (char_length(area) between 1 and 60),
  title text not null check (char_length(title) between 1 and 200),
  detail text,
  entry_date date,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  author_name text,                              -- filled in by the database, as for notes
  created_at timestamptz not null default now(),
  constraint health_entries_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade
);
create index on public.health_entries (person_id, part);

-- Not on public.people: everyone who was given only the card can read that whole row
create table public.person_details (
  person_id uuid primary key,
  family_id uuid not null,
  insurance_number text,
  height text,                                   -- as the person wrote it
  weight text,
  needs_support boolean not null default false,  -- shows the support plan
  agreed_how text,                               -- how a parent in someone's care agreed to this record
  agreed_on date,
  constraint person_details_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade
);

-- Only the owner reads their profile, so nobody can tell what is switched on. Off hides a part; it deletes nothing.
alter table public.profiles add column women_parts text[] not null default '{}'
  check (women_parts <@ array['pregnancy', 'after_birth', 'periods', 'pcos', 'sexual_health']);

-- A visit had a day but no hour. Both are needed for a reminder, and for a calendar later.
alter table public.records
  add column visit_time time,
  add column visit_time_zone text,               -- such as Europe/Athens; empty means the zone of the phone
  add constraint records_visit_time_needs_a_day check (visit_time is null or record_date is not null);

-- A reminder belongs to the one who set it. Nobody else sees it, not even the other parent, who can set their own.
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  family_id uuid not null,
  person_id uuid not null,                       -- who it is about
  kind text not null check (kind in ('medicine', 'visit', 'other')),
  title text not null check (char_length(title) between 1 and 200),
  medication_id uuid,
  record_id uuid,                                -- the visit
  times time[] not null default '{}' check (cardinality(times) <= 12 and array_position(times, null) is null),
  every_days smallint not null default 1 check (every_days between 1 and 365),   -- 2 is every other day, counted from starts_on
  weekdays smallint[] not null default '{1,2,3,4,5,6,7}'
    check (cardinality(weekdays) >= 1 and weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]),  -- 1 is Monday
  starts_on date not null default current_date,
  ends_on date check (ends_on >= starts_on),
  minutes_before integer[] not null default '{}'
    check (cardinality(minutes_before) <= 5 and array_position(minutes_before, null) is null and 0 <= all (minutes_before) and 43200 >= all (minutes_before)),
  is_on boolean not null default true,
  created_at timestamptz not null default now(),
  constraint reminders_same_family foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade,
  -- A medicine or visit that is deleted takes its reminders with it, and one that moves to another person takes them along
  constraint reminders_same_medicine foreign key (medication_id, person_id) references public.medications (id, person_id) on delete cascade on update cascade,
  constraint reminders_same_visit foreign key (record_id, person_id) references public.records (id, person_id) on delete cascade on update cascade,
  constraint reminders_make_sense check (case kind
    when 'visit' then record_id is not null and medication_id is null and cardinality(minutes_before) >= 1 and times = '{}'
    else record_id is null and cardinality(times) >= 1 and minutes_before = '{}' and (kind = 'medicine' or medication_id is null) end)
);
create index on public.reminders (user_id);
create index on public.reminders (person_id);
create index on public.reminders (medication_id);
create index on public.reminders (record_id);

-- ---------- 3. Papers: one paper, one place ----------
-- Someone who uploaded a paper keeps it only until it is used; after that, the record or picture it is on decides
create or replace function private.paper_is_on_a_record(path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.records where file_path = path)
      or exists (select 1 from public.record_papers where file_path = path)
      or exists (select 1 from public.health_pictures where file_path = path);
$$;

-- The same check for all three places. The lock stops two requests from using one paper in two places at the same moment.
create function private.check_paper_is_free(path text, fid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(path, 0));
  if private.paper_is_on_a_record(path) or (auth.uid() is not null and (
       split_part(path, '/', 1) <> fid::text
       or not exists (select 1 from storage.objects o where o.bucket_id = 'records' and o.name = path and o.owner_id = auth.uid()::text))) then
    raise exception 'That paper cannot be used here' using errcode = '42501';
  end if;
end; $$;

create or replace function private.check_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.specialty is null and new.doctor_id is not null then
    select d.specialty into new.specialty from public.doctors d where d.id = new.doctor_id and d.owner_user_id = auth.uid();
  end if;
  if new.file_path is not null and (tg_op = 'INSERT' or new.file_path is distinct from old.file_path) then
    perform private.check_paper_is_free(new.file_path, new.family_id);
  end if;
  return new;
end; $$;

create function private.check_extra_paper() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A profile photo follows other rules, so it can never be used as a paper or a health picture
  if split_part(new.file_path, '/', 2) = 'photos' then raise exception 'That paper cannot be used here' using errcode = '42501'; end if;
  perform private.check_paper_is_free(new.file_path, new.family_id);
  return new;
end; $$;
create trigger check_extra_paper before insert on public.record_papers for each row execute function private.check_extra_paper();
create trigger check_extra_paper before insert on public.health_pictures for each row execute function private.check_extra_paper();

-- Whoever deletes one of these may also remove its file. This also runs when a whole record is deleted.
create trigger after_record_delete after delete on public.record_papers for each row execute function private.after_record_delete();
create trigger after_record_delete after delete on public.health_pictures for each row execute function private.after_record_delete();

alter policy "open papers and photos" on storage.objects using (bucket_id = 'records' and (
  exists (select 1 from public.records r where r.file_path = objects.name)
  or exists (select 1 from public.record_papers x where x.file_path = objects.name)
  or exists (select 1 from public.health_pictures h where h.file_path = objects.name)
  or private.can_see_person(private.photo_person(name))
  or private.may_remove_paper(name)
  or (owner_id = auth.uid()::text and private.photo_person(name) is null and not private.paper_is_on_a_record(name))));

-- ---------- 4. Notes: a helper may write them ----------
create function private.is_helper(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.person_access a join public.people p on p.id = a.person_id
    where a.person_id = pid and a.user_id = auth.uid() and a.level = 'helper' and p.owner_user_id is null);
$$;

create function private.write_down_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
    new.author_name := coalesce(
      (select nullif(trim(f.display_name), '') from public.profiles f where f.user_id = auth.uid()),
      (select p.full_name from public.people p where p.owner_user_id = auth.uid()));
  end if;
  return new;
end; $$;
create trigger write_down_author before insert on public.care_notes for each row execute function private.write_down_author();
create trigger write_down_author before insert on public.health_entries for each row execute function private.write_down_author();

-- A note says who wrote it, so only that person can change its words. A parent can still hide or delete it.
create function private.keep_note_words() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from old.created_by
     and (new.kind, new.title, new.amount, new.detail, new.happened_on, new.happened_at, new.after_what)
       is distinct from (old.kind, old.title, old.amount, old.detail, old.happened_on, old.happened_at, old.after_what) then
    raise exception 'Only the person who wrote this note can change it' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger keep_note_words before update on public.care_notes for each row execute function private.keep_note_words();
-- Both parents keep the support plan, so either may change an entry. It then shows the name of whoever wrote the words it has now.
create trigger write_down_author_again before update of area, title, detail, entry_date on public.health_entries for each row
  when (old.* is distinct from new.*) execute function private.write_down_author();

-- ---------- 5. Reminders end when access ends ----------
create function private.after_access_ends() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reminders where person_id = old.person_id and user_id = old.user_id;
  return null;
end; $$;
create trigger after_access_ends after delete on public.person_access for each row execute function private.after_access_ends();

-- A paper moved to someone this person cannot open must not leave their reminder behind there
create function private.after_reminder_moves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.people p where p.id = new.person_id and p.owner_user_id = new.user_id)
     and not exists (select 1 from public.person_access a where a.person_id = new.person_id and a.user_id = new.user_id) then
    delete from public.reminders where id = new.id;
  end if;
  return null;
end; $$;
create trigger after_reminder_moves after update of person_id on public.reminders for each row
  when (old.person_id is distinct from new.person_id) execute function private.after_reminder_moves();

-- ---------- 6. Row rules ----------
-- Supabase opens new tables to everyone by default, so first close them, then open only what is needed
do $$ declare t text; begin
  foreach t in array array['record_papers', 'care_notes', 'health_pictures', 'periods', 'health_entries', 'person_details', 'reminders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, delete on public.%I to authenticated', t);
  end loop;
end $$;
-- Whose row it is, who wrote it and which file it holds can never be edited
grant update (position) on public.record_papers to authenticated;
grant update (kind, title, amount, detail, happened_on, happened_at, after_what, is_private) on public.care_notes to authenticated;
grant update (title, taken_on) on public.health_pictures to authenticated;
grant update (started_on, ended_on, flow, pain, feeling) on public.periods to authenticated;
grant update (area, title, detail, entry_date) on public.health_entries to authenticated;
grant update (insurance_number, height, weight, needs_support, agreed_how, agreed_on) on public.person_details to authenticated;
grant update (title, times, every_days, weekdays, starts_on, ends_on, minutes_before, is_on) on public.reminders to authenticated;

-- An extra photo follows its record: whoever can open the record can open it
create policy "read" on public.record_papers for select to authenticated
  using (exists (select 1 from public.records r where r.id = record_papers.record_id));
create policy "read" on public.health_pictures for select to authenticated
  using (private.can_see_row(person_id, array['pictures'], '{}'));
create policy "read" on public.periods for select to authenticated
  using (private.can_see_row(person_id, array['periods'], '{}'));
create policy "read" on public.health_entries for select to authenticated
  using (private.can_see_row(person_id, case when part in ('food', 'support') then '{}'::text[] else array[part] end, array['everything', 'helper']));
create policy "read" on public.person_details for select to authenticated
  using (private.can_see_row(person_id, '{}', array['everything']));

do $$ declare t text; begin
  foreach t in array array['record_papers', 'health_pictures', 'periods', 'health_entries', 'person_details'] loop
    execute format('create policy "add" on public.%I for insert to authenticated with check (private.can_edit_person(person_id))', t);
    execute format('create policy "change" on public.%I for update to authenticated using (private.can_edit_person(person_id)) with check (private.can_edit_person(person_id))', t);
    execute format('create policy "delete" on public.%I for delete to authenticated using (private.can_edit_person(person_id))', t);
  end loop;
end $$;

-- Women's health is written only on one's own record, so a mother's recovery can never land on the baby's
create policy "women's health is one's own" on public.health_entries as restrictive for insert to authenticated
  with check (part in ('food', 'support') or private.owns_person(person_id));

-- A helper reads a child's notes too, so a medicine is not given twice. Parents can hide a note from the helper.
create policy "read" on public.care_notes for select to authenticated
  using (private.can_edit_person(person_id)
    or (not is_private and (private.is_helper(person_id) or 'notes' = any (private.shared_parts(person_id)))));
create policy "add" on public.care_notes for insert to authenticated
  with check (created_by = auth.uid() and (private.can_edit_person(person_id) or (not is_private and private.is_helper(person_id))));
create policy "change" on public.care_notes for update to authenticated
  using (private.can_edit_person(person_id) or (created_by = auth.uid() and not is_private and private.is_helper(person_id)))
  with check (private.can_edit_person(person_id) or (created_by = auth.uid() and not is_private and private.is_helper(person_id)));
create policy "delete" on public.care_notes for delete to authenticated
  using (private.can_edit_person(person_id) or (created_by = auth.uid() and not is_private and private.is_helper(person_id)));

-- Only about someone the caller can open, and only for a medicine or visit the caller can read
create policy "read" on public.reminders for select to authenticated
  using (user_id = auth.uid() and private.can_see_person(person_id));
create policy "add" on public.reminders for insert to authenticated
  with check (user_id = auth.uid() and private.can_see_person(person_id)
    and (medication_id is null or exists (select 1 from public.medications m where m.id = medication_id))
    and (record_id is null or exists (select 1 from public.records r where r.id = record_id and r.type = 'visit')));
create policy "change" on public.reminders for update to authenticated
  using (user_id = auth.uid() and private.can_see_person(person_id)) with check (user_id = auth.uid() and private.can_see_person(person_id));
create policy "delete" on public.reminders for delete to authenticated using (user_id = auth.uid());

-- ---------- 7. A support plan on a link, only when a parent switches it on ----------
alter table public.share_links
  drop constraint share_links_sections_check,
  add constraint share_links_sections_check check (sections <@ array['allergies', 'medicines', 'conditions', 'labs', 'scans', 'vaccinations', 'visits', 'operations', 'other', 'contact', 'support']);
-- The same function as in 0004, with the last part added
create or replace function private.page_for(pid uuid, sections text[], parts text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'person', (select jsonb_build_object('full_name', p.full_name, 'birth_date', p.birth_date)
        || case when 'contact' = any (sections) then jsonb_build_object('emergency_contact_name', p.emergency_contact_name, 'emergency_contact_phone', p.emergency_contact_phone) else '{}' end
      from public.people p where p.id = pid),
    'conditions', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'since', c.since) order by c.created_at) from public.conditions c
      where c.person_id = pid and 'conditions' = any (sections) and private.parts_of(c.part) <@ parts), '[]'),
    'allergies', coalesce((select jsonb_agg(jsonb_build_object('substance', a.substance, 'reaction', a.reaction) order by a.created_at) from public.allergies a
      where a.person_id = pid and 'allergies' = any (sections)), '[]'),
    'medications', coalesce((select jsonb_agg(jsonb_build_object('local_name', m.local_name, 'generic_name', m.generic_name, 'strength', m.strength, 'country', m.country) order by m.created_at) from public.medications m
      where m.person_id = pid and m.is_current and 'medicines' = any (sections) and private.parts_of(m.part) <@ parts), '[]'),
    'pregnancy_due', case when 'pregnancy' = any (parts) then (select g.due_date from public.pregnancies g where g.person_id = pid and g.status = 'active' order by g.created_at desc limit 1) end,
    'records', coalesce((select jsonb_agg(jsonb_build_object('type', r.type, 'title', r.title, 'record_date', r.record_date, 'country', r.country, 'provider', r.provider, 'notes', r.notes, 'specialty', r.specialty)
        order by r.record_date desc nulls last) from public.records r
      where r.person_id = pid and private.parts_of(r.part, r.specialty, r.pregnancy_id) <@ parts
        and case r.type when 'lab' then 'labs' when 'imaging' then 'scans' when 'vaccine' then 'vaccinations' when 'visit' then 'visits'
              when 'surgery' then 'operations' when 'prescription' then 'medicines' else 'other' end = any (sections)), '[]'))
    -- Only when it was switched on, so every page and link made before today stays exactly the same
    || case when 'support' = any (sections) then jsonb_build_object('support', coalesce((select jsonb_agg(jsonb_build_object('area', e.area, 'title', e.title, 'detail', e.detail, 'entry_date', e.entry_date) order by e.area, e.created_at)
      from public.health_entries e where e.person_id = pid and e.part = 'support'), '[]')) else '{}' end;
$$;

-- ---------- 8. Who may call what ----------
revoke execute on function private.check_paper_is_free(text, uuid), private.check_extra_paper(), private.write_down_author(), private.keep_note_words(),
  private.after_access_ends(), private.after_reminder_moves(), private.is_helper(uuid) from public, anon, authenticated;
grant execute on function private.is_helper(uuid) to authenticated;

commit;
