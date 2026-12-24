-- SEEN: a 30-day bin for records, and deleting an account
--
-- DRAFT. Not live. Needs lulu's yes before it runs on the real database, and goes after 0005 and 0006.
--
--   * A deleted record leaves every screen, page and link at once. Whoever keeps the record can
--     bring it back for 30 days.
--   * Someone can delete their account. Their own record goes, and so do the records only they keep.
--     A child who has another parent here stays with that parent.

begin;

-- ---------- 1. The bin ----------
alter table public.records add column deleted_at timestamptz;
create index records_in_the_bin on public.records (person_id) where deleted_at is not null;

-- On top of every other rule: nobody reads a deleted record, or opens its paper, as if it were still there
create policy "not in the bin" on public.records as restrictive for select to authenticated using (deleted_at is null);
-- A deleted visit does not ring. Its reminder comes back with it.
create policy "not for a deleted visit" on public.reminders as restrictive for select to authenticated
  using (record_id is null or exists (select 1 from public.records r where r.id = record_id));

-- The same function as in 0005, leaving out the bin and adding periods. Pages and links are built past the row rules, so they leave the bin out themselves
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
      where r.person_id = pid and r.deleted_at is null and private.parts_of(r.part, r.specialty, r.pregnancy_id) <@ parts
        and case r.type when 'lab' then 'labs' when 'imaging' then 'scans' when 'vaccine' then 'vaccinations' when 'visit' then 'visits'
              when 'surgery' then 'operations' when 'prescription' then 'medicines' else 'other' end = any (sections)), '[]'))
    -- Only when it was switched on, so every page and link made before today stays exactly the same
    || case when 'support' = any (sections) then jsonb_build_object('support', coalesce((select jsonb_agg(jsonb_build_object('area', e.area, 'title', e.title, 'detail', e.detail, 'entry_date', e.entry_date) order by e.area, e.created_at)
      from public.health_entries e where e.person_id = pid and e.part = 'support'), '[]')) else '{}' end
    -- Past dates only, and only when periods were switched on by name
    || case when 'periods' = any (parts) then jsonb_build_object('periods', coalesce((select jsonb_agg(jsonb_build_object('started_on', d.started_on, 'ended_on', d.ended_on, 'flow', d.flow, 'pain', d.pain) order by d.started_on desc)
      from (select * from public.periods where person_id = pid order by started_on desc limit 12) d), '[]')) else '{}' end;
$$;

create function public.bin_record(rid uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  update public.records r set deleted_at = now()
    where r.id = rid and r.deleted_at is null and private.can_edit_person(r.person_id) returning r.person_id into pid;
  if pid is null then raise exception 'Record not found'; end if;
  return pid;
end; $$;

create function public.restore_record(rid uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  update public.records r set deleted_at = null
    where r.id = rid and r.deleted_at > now() - interval '30 days' and private.can_edit_person(r.person_id) returning r.person_id into pid;
  if pid is null then raise exception 'Record not found'; end if;
  return pid;
end; $$;

create function public.my_bin()
returns table (id uuid, person_id uuid, title text, type public.record_type, days_left int)
language sql stable security definer set search_path = '' as $$
  select r.id, r.person_id, r.title, r.type, greatest(1, ceil(extract(epoch from r.deleted_at + interval '30 days' - now()) / 86400))::int
  from public.records r where r.deleted_at > now() - interval '30 days' and private.can_edit_person(r.person_id)
  order by r.deleted_at desc;
$$;

-- Deletes for good what has been in the bin for 30 days, or one record when it is named.
-- Returns the papers left to remove from storage, including any that failed last time.
create function public.empty_bin(rid uuid default null)
returns setof text language plpgsql security definer set search_path = '' as $$
begin
  delete from public.records r
    where private.can_edit_person(r.person_id) and case when rid is null then r.deleted_at <= now() - interval '30 days' else r.id = rid and r.deleted_at is not null end;
  delete from private.papers_to_remove w
    where w.user_id = auth.uid() and not exists (select 1 from storage.objects o where o.bucket_id = 'records' and o.name = w.path);
  return query select w.path from private.papers_to_remove w where w.user_id = auth.uid();
end; $$;

-- ---------- 2. What was already in use stays switched on ----------
update public.profiles f set women_parts = array(select distinct unnest(f.women_parts || s.used)) from (
  select p.owner_user_id, array_agg(distinct case when g.status = 'born' then 'after_birth' else 'pregnancy' end) as used
  from public.pregnancies g join public.people p on p.id = g.person_id where g.status in ('active', 'born') and p.owner_user_id is not null group by 1) s
where s.owner_user_id = f.user_id;

-- ---------- 3. Deleting an account ----------
-- The records that go with it: my own, and those of children or others that only I keep
create function private.goes_with_me()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.people p
  where p.owner_user_id = auth.uid()
     or (p.owner_user_id is null
       and exists (select 1 from public.person_access a where a.person_id = p.id and a.user_id = auth.uid() and a.level = 'manager')
       and not private.managers_besides_me(p.id));
$$;

-- What the screen says before anything is deleted
create function public.account_deletion_preview()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'deleted', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'mine', p.owner_user_id is not null) order by p.created_at)
      from public.people p where p.id in (select private.goes_with_me())), '[]'),
    'kept', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name) order by p.created_at)
      from public.people p join public.person_access a on a.person_id = p.id and a.user_id = auth.uid() and a.level = 'manager'
      where p.owner_user_id is null and private.managers_besides_me(p.id)), '[]'),
    'records', (select count(*) from public.records r where r.deleted_at is null and r.person_id in (select private.goes_with_me())));
$$;

-- Papers and photos can only be removed through storage, so they go first and this names them
create function private.papers_that_go()
returns setof text language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'records' and (
    exists (select 1 from public.records r where r.file_path = o.name and r.person_id in (select private.goes_with_me()))
    or exists (select 1 from public.record_papers x where x.file_path = o.name and x.person_id in (select private.goes_with_me()))
    or exists (select 1 from public.health_pictures h where h.file_path = o.name and h.person_id in (select private.goes_with_me()))
    or private.photo_person(o.name) in (select private.goes_with_me())
    -- uploaded by me and never put on a record
    or (o.owner_id = auth.uid()::text and private.photo_person(o.name) is null and not private.paper_is_on_a_record(o.name)));
$$;

create function public.prepare_account_deletion()
returns setof text language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from private.papers_to_remove where user_id = auth.uid();
  insert into private.papers_to_remove (path, user_id) select n, auth.uid() from private.papers_that_go() n on conflict do nothing;
  return query select w.path from private.papers_to_remove w where w.user_id = auth.uid();
end; $$;

create function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); fam record; heir uuid;
begin
  if me is null then raise exception 'not signed in'; end if;
  if exists (select 1 from private.papers_that_go()) then raise exception 'Papers are still being removed'; end if;

  -- A child who stays keeps their doctors
  update public.doctors d set owner_user_id = s.other from (
    select distinct on (r.doctor_id) r.doctor_id, a.user_id as other
    from public.records r join public.person_access a on a.person_id = r.person_id and a.level = 'manager' and a.user_id <> me
    where r.person_id not in (select private.goes_with_me()) and r.doctor_id is not null
    order by r.doctor_id, a.created_at) s
  where d.id = s.doctor_id and d.owner_user_id = me;

  delete from public.people where id in (select private.goes_with_me());
  update public.invites set revoked = true where created_by = me and accepted_at is null;

  for fam in select f.id, f.created_by, m.role from public.families f left join public.family_memberships m on m.family_id = f.id and m.user_id = me
    where f.created_by = me or m.user_id is not null
  loop
    -- The family passes to whoever was named, else another parent, else whoever has been here longest. Never to a helper if anyone else can.
    select m.user_id into heir from public.family_memberships m
      where m.family_id = fam.id and m.user_id <> me
      order by m.role = 'keeper' desc, m.is_next_keeper desc,
        exists (select 1 from public.person_access a join public.people p on p.id = a.person_id where p.family_id = fam.id and a.user_id = m.user_id and a.level = 'manager') desc,
        m.role = 'editor' desc, m.created_at limit 1;
    if heir is null then
      delete from public.families where id = fam.id;
    else
      if fam.role = 'keeper' then
        update public.family_memberships set role = 'editor', is_next_keeper = false where family_id = fam.id and user_id = me;
        update public.family_memberships set role = 'keeper', is_next_keeper = false where family_id = fam.id and user_id = heir;
      end if;
      -- Without this, deleting the person who started the family would delete everyone in it
      if fam.created_by = me then update public.families set created_by = heir where id = fam.id; end if;
    end if;
  end loop;

  delete from auth.users where id = me;
end; $$;

-- ---------- 4. Who may call what ----------
do $$ declare f text; begin
  foreach f in array array['private.goes_with_me()', 'private.papers_that_go()', 'public.bin_record(uuid)', 'public.restore_record(uuid)', 'public.my_bin()',
    'public.empty_bin(uuid)', 'public.account_deletion_preview()', 'public.prepare_account_deletion()', 'public.delete_my_account()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    if f like 'public.%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;

commit;
