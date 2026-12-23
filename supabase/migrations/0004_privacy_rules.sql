-- SEEN privacy rules (live since 2026-12-23)
--
-- Before this file, everyone in a family could read every record in it. Now access is
-- decided person by person:
--   * An adult's own record belongs to them. Nobody else can open it until they share it.
--   * Sharing has three sizes: card, page, everything. Private parts are never included;
--     each one is added by name.
--   * A child, or a parent someone cares for, has managers (the parents) with equal control.
--     A helper can read one child and nothing else.
-- Being in a family no longer opens any health record by itself.
--
-- It also fixes: rows that point at a person in another family, share links whose end date
-- can be moved, and share links that hand out mental health records.

begin;

-- ---------- 1. Whose record is it? ----------
alter table public.people
  add column owner_user_id uuid references auth.users(id) on delete set null,
  add column created_by uuid default auth.uid() references auth.users(id) on delete set null;
comment on column public.people.owner_user_id is 'The adult whose own record this is. Empty for a child or someone cared for.';

update public.people p set owner_user_id = f.created_by
from public.families f
where f.id = p.family_id
  and p.id in (
    select distinct on (f2.created_by) p2.id
    from public.people p2 join public.families f2 on f2.id = p2.family_id
    where p2.is_self or p2.relationship ~* '^me\M'
    order by f2.created_by, p2.is_self desc, p2.created_at
  );
create unique index people_one_own_record on public.people (owner_user_id);

-- ---------- 2. Who else may see it? ----------
create table public.person_access (
  person_id uuid not null references public.people(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  level text not null check (level in ('card', 'page', 'everything', 'helper', 'manager')),
  parts text[] not null default '{}' check (parts <@ array[
    'pregnancy', 'after_birth', 'periods', 'pcos', 'sexual_health', 'mental_health', 'notes', 'pictures']),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (person_id, user_id)
);
create index on public.person_access (user_id);
alter table public.person_access enable row level security;
revoke all on public.person_access from anon, authenticated;
grant select on public.person_access to authenticated;  -- changed only by the functions below

-- People who could already change a child's record keep that. People who could only read keep reading.
-- An adult's own record is NOT carried over: it becomes private until its owner shares it.
insert into public.person_access (person_id, user_id, level)
select p.id, m.user_id, case when m.role in ('keeper', 'editor') then 'manager' else 'helper' end
from public.people p join public.family_memberships m on m.family_id = p.family_id
where p.owner_user_id is null;

-- Something that belongs to a private part can be marked, so the card, the page and links leave it out
alter table public.records     add column part text;
alter table public.medications add column part text;
alter table public.conditions  add column part text;
do $$ declare t text; begin
  foreach t in array array['records', 'medications', 'conditions'] loop
    execute format($f$alter table public.%I add constraint %I check (part in (
      'pregnancy', 'after_birth', 'periods', 'pcos', 'sexual_health', 'mental_health', 'notes', 'pictures'))$f$, t, t || '_part_check');
  end loop;
end $$;

-- ---------- 3. Rows can only point inside their own family ----------
-- Each new key replaces the old one: with both, the API cannot tell which one a joined read should follow
alter table public.people      add constraint people_id_family unique (id, family_id);
alter table public.doctors     add constraint doctors_id_family unique (id, family_id);
alter table public.pregnancies add constraint pregnancies_id_person unique (id, person_id);
do $$ declare t text; begin
  foreach t in array array['records', 'medications', 'conditions', 'allergies', 'share_links', 'pregnancies', 'growth_measurements'] loop
    execute format('alter table public.%I drop constraint %I, add constraint %I foreign key (person_id, family_id) references public.people (id, family_id) on delete cascade', t, t || '_person_id_fkey', t || '_same_family');
  end loop;
end $$;
alter table public.records
  drop constraint records_doctor_id_fkey, drop constraint records_pregnancy_id_fkey,
  add constraint records_doctor_same_family foreign key (doctor_id, family_id) references public.doctors (id, family_id) on delete set null (doctor_id),
  add constraint records_pregnancy_same_person foreign key (pregnancy_id, person_id) references public.pregnancies (id, person_id) on delete set null (pregnancy_id);
alter table public.pregnancies
  drop constraint pregnancies_baby_person_id_fkey,
  add constraint pregnancies_baby_same_family foreign key (baby_person_id, family_id) references public.people (id, family_id) on delete set null (baby_person_id);

-- ---------- 4. The questions every rule asks ----------
create function private.owns_person(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people where id = pid and owner_user_id = auth.uid());
$$;

-- The owner, or a manager when the person has no sign-in of their own
create function private.can_edit_person(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.people p
    where p.id = pid and (p.owner_user_id = auth.uid() or (p.owner_user_id is null and exists (
      select 1 from public.person_access a where a.person_id = p.id and a.user_id = auth.uid() and a.level = 'manager'))));
$$;

-- What was shared with the caller, or nothing
create function private.shared_level(pid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select a.level from public.person_access a where a.person_id = pid and a.user_id = auth.uid();
$$;
create function private.shared_parts(pid uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce((select a.parts from public.person_access a where a.person_id = pid and a.user_id = auth.uid()), '{}');
$$;

create function private.can_see_person(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_edit_person(pid) or private.shared_level(pid) is not null;
$$;

-- Which private parts a row belongs to
create function private.parts_of(part text, specialty text default null, pregnancy_id uuid default null)
returns text[] language sql immutable set search_path = '' as $$
  select array_remove(array[
    part,
    case when lower(specialty) in ('psychiatrist', 'psychologist', 'psychiatry / psychology') then 'mental_health' end,
    case when pregnancy_id is not null then 'pregnancy' end], null);
$$;

-- A row in a private part needs every one of its parts. Any other row needs a big enough share.
create function private.can_see_row(pid uuid, row_parts text[], levels text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_edit_person(pid)
    or case when cardinality(row_parts) > 0 then row_parts <@ private.shared_parts(pid)
            else coalesce(private.shared_level(pid) = any (levels), false) end;
$$;

-- True only while a new child's record is being saved, before its first manager is written down
create function private.has_no_access_yet(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.person_access where person_id = pid)
     and not exists (select 1 from public.people where id = pid);
$$;

create function private.managers_besides_me(pid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.person_access where person_id = pid and level = 'manager' and user_id <> auth.uid());
$$;

create function private.keeps_records_in(fid uuid, member uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.people p left join public.person_access a on a.person_id = p.id and a.user_id = member and a.level = 'manager'
    where p.family_id = fid and (p.owner_user_id = member or a.user_id is not null));
$$;

-- ---------- 5. Triggers ----------
create function private.before_person_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
    if new.is_self and new.owner_user_id is null then new.owner_user_id := auth.uid(); end if;
  end if;
  return new;
end; $$;
create trigger before_person_insert before insert on public.people for each row execute function private.before_person_insert();

create function private.after_person_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_user_id is null and new.created_by is not null then
    insert into public.person_access (person_id, user_id, level, granted_by) values (new.id, new.created_by, 'manager', new.created_by);
  end if;
  return null;
end; $$;
create trigger after_person_insert after insert on public.people for each row execute function private.after_person_insert();

-- A record may only carry a paper that the same person has just uploaded, and only one record can carry it.
-- Without this, someone could attach another person's private paper to a record they can open.
create unique index records_one_paper on public.records (file_path) where file_path is not null;
create function private.check_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.specialty is null and new.doctor_id is not null then
    select d.specialty into new.specialty from public.doctors d where d.id = new.doctor_id and d.owner_user_id = auth.uid();
  end if;
  if auth.uid() is not null and new.file_path is not null and (tg_op = 'INSERT' or new.file_path is distinct from old.file_path) then
    if not exists (select 1 from storage.objects o where o.bucket_id = 'records' and o.name = new.file_path and o.owner_id = auth.uid()::text)
       or split_part(new.file_path, '/', 1) <> new.family_id::text then
      raise exception 'That paper cannot be used here' using errcode = '42501';
    end if;
  end if;
  return new;
end; $$;
create trigger check_record before insert or update on public.records for each row execute function private.check_record();

-- After a record is deleted, whoever deleted it may also remove its paper from storage
create table private.papers_to_remove (path text not null, user_id uuid not null references auth.users(id) on delete cascade, primary key (path, user_id));
create function private.after_record_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.file_path is not null and auth.uid() is not null then
    insert into private.papers_to_remove values (old.file_path, auth.uid()) on conflict do nothing;
  end if;
  return null;
end; $$;
create trigger after_record_delete after delete on public.records for each row execute function private.after_record_delete();
create function private.may_remove_paper(path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.papers_to_remove r where r.path = may_remove_paper.path and r.user_id = auth.uid());
$$;

-- Leaving a family ends every share that person had in it
create function private.after_member_leaves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.person_access a using public.people p
  where p.id = a.person_id and p.family_id = old.family_id and a.user_id = old.user_id and a.level <> 'manager';
  return null;
end; $$;
create trigger after_member_leaves after delete on public.family_memberships for each row execute function private.after_member_leaves();

-- ---------- 6. Row rules ----------
do $$ declare r record; begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public'
    and tablename in ('people', 'records', 'medications', 'conditions', 'allergies', 'doctors', 'pregnancies', 'growth_measurements', 'share_links', 'invites', 'family_memberships')
  loop execute format('drop policy %I on public.%I', r.policyname, r.tablename); end loop;
end $$;

create policy "see own access and access I gave" on public.person_access for select to authenticated
  using (user_id = auth.uid() or private.can_edit_person(person_id));

create policy "see people shared with me" on public.people for select to authenticated
  using (private.can_see_person(id) or owner_user_id = auth.uid()
    or (owner_user_id is null and created_by = auth.uid() and private.has_no_access_yet(id)));
create policy "add people" on public.people for insert to authenticated
  with check (created_by = auth.uid() and (
    (owner_user_id is null and private.can_edit_family(family_id)) or (owner_user_id = auth.uid() and private.is_family_member(family_id))));
create policy "change people" on public.people for update to authenticated
  using (private.can_edit_person(id)) with check (private.can_edit_person(id));
create policy "delete people" on public.people for delete to authenticated
  using (private.can_edit_person(id) and not private.managers_besides_me(id));
-- Whose record it is cannot be edited
revoke update on public.people from authenticated;
grant update (full_name, relationship, birth_date, home_country, sex, blood_type, emergency_contact_name, emergency_contact_phone, emergency_notes)
  on public.people to authenticated;

create policy "read" on public.allergies for select to authenticated
  using (private.can_see_row(person_id, '{}', array['card', 'page', 'everything', 'helper']));
create policy "read" on public.conditions for select to authenticated
  using (private.can_see_row(person_id, private.parts_of(part), array['card', 'page', 'everything', 'helper']));
create policy "read" on public.medications for select to authenticated
  using (private.can_see_row(person_id, private.parts_of(part), case when is_current then array['card', 'page', 'everything', 'helper'] else array['everything', 'helper'] end));
create policy "read" on public.records for select to authenticated
  using (private.can_see_row(person_id, private.parts_of(part, specialty, pregnancy_id), array['everything', 'helper']));
create policy "read" on public.pregnancies for select to authenticated
  using (private.can_see_row(person_id, array['pregnancy'], '{}'));
create policy "read" on public.growth_measurements for select to authenticated
  using (private.can_see_row(person_id, '{}', array['everything', 'helper']));

do $$ declare t text; begin
  foreach t in array array['records', 'medications', 'conditions', 'allergies', 'pregnancies', 'growth_measurements'] loop
    execute format('create policy "add" on public.%I for insert to authenticated with check (private.can_edit_person(person_id))', t);
    execute format('create policy "change" on public.%I for update to authenticated using (private.can_edit_person(person_id)) with check (private.can_edit_person(person_id))', t);
    execute format('create policy "delete" on public.%I for delete to authenticated using (private.can_edit_person(person_id))', t);
  end loop;
end $$;

-- A list of doctors says a lot about someone, so it belongs to the person who wrote it.
-- Others see a doctor only through a record they can open.
alter table public.doctors add column owner_user_id uuid default auth.uid() references auth.users(id) on delete cascade;
update public.doctors d set owner_user_id = f.created_by from public.families f where f.id = d.family_id;
create policy "read" on public.doctors for select to authenticated
  using (owner_user_id = auth.uid() or exists (select 1 from public.records r where r.doctor_id = doctors.id));
create policy "add" on public.doctors for insert to authenticated with check (owner_user_id = auth.uid() and private.is_family_member(family_id));
create policy "change" on public.doctors for update to authenticated using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid() and private.is_family_member(family_id));
create policy "delete" on public.doctors for delete to authenticated using (owner_user_id = auth.uid());

-- ---------- 7. Links for a doctor, a school or an emergency ----------
alter table public.share_links drop constraint share_links_kind_check;
alter table public.share_links
  add constraint share_links_kind_check check (kind in ('summary', 'emergency', 'school')),
  add column sections text[] not null default array['allergies', 'medicines', 'conditions', 'labs', 'scans', 'vaccinations', 'visits', 'operations', 'other']
    check (sections <@ array['allergies', 'medicines', 'conditions', 'labs', 'scans', 'vaccinations', 'visits', 'operations', 'other', 'contact']),
  add column parts text[] not null default '{}' check (parts <@ array[
    'pregnancy', 'after_birth', 'periods', 'pcos', 'sexual_health', 'mental_health', 'notes', 'pictures']),
  -- A school never gets private parts
  add constraint school_gets_no_private_parts check (kind <> 'school' or parts = '{}');
create policy "read" on public.share_links for select to authenticated using (private.can_edit_person(person_id));
create policy "add" on public.share_links for insert to authenticated
  with check (private.can_edit_person(person_id) and created_by = auth.uid() and not revoked and expires_at <= now() + interval '30 days 5 minutes');
create policy "stop" on public.share_links for update to authenticated
  using (private.can_edit_person(person_id)) with check (private.can_edit_person(person_id) and revoked);
-- A link can be stopped. Nothing else about it can change.
revoke update, delete on public.share_links from authenticated;
grant update (revoked) on public.share_links to authenticated;

-- The one page: used by links, and by someone who was given "my page"
create function private.page_for(pid uuid, sections text[], parts text[])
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
              when 'surgery' then 'operations' when 'prescription' then 'medicines' else 'other' end = any (sections)), '[]'));
$$;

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
  else
    page := private.page_for(link.person_id, link.sections, link.parts);
  end if;
  return page || jsonb_build_object('kind', link.kind, 'expires_at', link.expires_at);
end; $$;

-- "My page", for someone it was shared with
create function public.get_person_page(pid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.can_edit_person(pid) or coalesce(private.shared_level(pid) in ('page', 'everything'), false)) then return null; end if;
  return private.page_for(pid, array['allergies', 'medicines', 'conditions', 'labs', 'scans', 'vaccinations', 'visits', 'operations', 'other'],
    case when private.can_edit_person(pid) then '{}' else private.shared_parts(pid) end);
end; $$;

-- ---------- 8. Sharing, and taking it back ----------
create function public.share_my_record(member uuid, new_level text, new_parts text[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare mine public.people%rowtype;
begin
  select * into mine from public.people where owner_user_id = auth.uid();
  if not found then raise exception 'You have no record of your own yet'; end if;
  if member = auth.uid() then raise exception 'This is your own record'; end if;
  if new_level is null or new_level not in ('card', 'page', 'everything') then raise exception 'Choose what to share'; end if;
  if not exists (select 1 from public.family_memberships where family_id = mine.family_id and user_id = member) then raise exception 'Invite this person first'; end if;
  insert into public.person_access (person_id, user_id, level, parts, granted_by) values (mine.id, member, new_level, coalesce(new_parts, '{}'), auth.uid())
    on conflict (person_id, user_id) do update set level = excluded.level, parts = excluded.parts, granted_by = excluded.granted_by;
end; $$;

create function public.stop_sharing_my_record(member uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.person_access a using public.people p
  where p.id = a.person_id and p.owner_user_id = auth.uid() and a.user_id = member;
$$;

-- The other parent gets equal control. Neither parent can remove the other.
create function public.add_other_parent(pid uuid, member uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.owns_person(pid) or not private.can_edit_person(pid) then raise exception 'Only a parent can do this'; end if;
  if not exists (select 1 from public.family_memberships m join public.people p on p.family_id = m.family_id where p.id = pid and m.user_id = member) then raise exception 'Invite this person first'; end if;
  insert into public.person_access (person_id, user_id, level, granted_by) values (pid, member, 'manager', auth.uid())
    on conflict (person_id, user_id) do update set level = 'manager', parts = '{}', granted_by = excluded.granted_by;
end; $$;

create function public.add_helper(pid uuid, member uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.owns_person(pid) or not private.can_edit_person(pid) then raise exception 'Only a parent can do this'; end if;
  if not exists (select 1 from public.family_memberships m join public.people p on p.family_id = m.family_id where p.id = pid and m.user_id = member) then raise exception 'Invite this person first'; end if;
  insert into public.person_access (person_id, user_id, level, granted_by) values (pid, member, 'helper', auth.uid())
    on conflict (person_id, user_id) do nothing;  -- never turns a parent into a helper
end; $$;

create function public.end_helper(pid uuid, member uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.owns_person(pid) or not private.can_edit_person(pid) then raise exception 'Only a parent can do this'; end if;
  delete from public.person_access where person_id = pid and user_id = member and level = 'helper';
end; $$;

-- ---------- 9. Invitations say what they open ----------
alter table public.invites
  add column share_level text check (share_level in ('card', 'page', 'everything')),
  add column share_parts text[] not null default '{}' check (share_parts <@ array[
    'pregnancy', 'after_birth', 'periods', 'pcos', 'sexual_health', 'mental_health', 'notes', 'pictures']),
  add column child_ids uuid[] not null default '{}',
  add column child_level text not null default 'helper' check (child_level in ('manager', 'helper')),
  add constraint invites_never_hand_over_the_family check (role <> 'keeper') not valid,
  add constraint invites_parts_need_a_level check (share_level is not null or share_parts = '{}');
-- Whoever holds an invitation can use it, so only its writer can read it
create policy "read" on public.invites for select to authenticated using (created_by = auth.uid());
create policy "add" on public.invites for insert to authenticated
  with check (created_by = auth.uid() and private.can_edit_family(family_id) and accepted_by is null and accepted_at is null and not revoked
    and expires_at <= now() + interval '7 days 5 minutes'
    and not exists (select 1 from unnest(child_ids) c where private.owns_person(c) or not private.can_edit_person(c)));
create policy "cancel" on public.invites for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid() and revoked);
revoke update, delete on public.invites from authenticated;
grant update (revoked) on public.invites to authenticated;

create or replace function public.accept_invite(invite_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare inv public.invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into inv from public.invites
   where token = invite_token and not revoked and accepted_at is null and expires_at > now() and role <> 'keeper'
   for update;
  if not found then raise exception 'This invite link is no longer valid'; end if;
  if inv.created_by = auth.uid() then raise exception 'This invitation is for someone else'; end if;
  insert into public.family_memberships (family_id, user_id, role) values (inv.family_id, auth.uid(), inv.role)
    on conflict (family_id, user_id) do nothing;
  -- Only what the writer of the invitation still controls today
  if inv.share_level is not null then
    insert into public.person_access (person_id, user_id, level, parts, granted_by)
      select p.id, auth.uid(), inv.share_level, inv.share_parts, inv.created_by from public.people p
      where p.owner_user_id = inv.created_by and p.family_id = inv.family_id
      on conflict (person_id, user_id) do update set level = excluded.level, parts = excluded.parts, granted_by = excluded.granted_by;
  end if;
  insert into public.person_access as existing (person_id, user_id, level, granted_by)
    select p.id, auth.uid(), inv.child_level, inv.created_by
    from public.people p join public.person_access a on a.person_id = p.id and a.user_id = inv.created_by and a.level = 'manager'
    where p.id = any (inv.child_ids) and p.owner_user_id is null and p.family_id = inv.family_id
    on conflict (person_id, user_id) do update set level = excluded.level, parts = '{}', granted_by = excluded.granted_by where existing.level = 'helper';
  update public.invites set accepted_by = auth.uid(), accepted_at = now() where id = inv.id;
  return inv.family_id;
end; $$;

-- ---------- 10. The family itself ----------
create policy "read" on public.family_memberships for select to authenticated using (user_id = auth.uid() or private.is_family_member(family_id));
-- The keeper can end someone's place, but not of anyone who keeps a record here, such as the other parent
create policy "end a place" on public.family_memberships for delete to authenticated
  using (user_id <> auth.uid() and private.is_family_keeper(family_id) and not private.keeps_records_in(family_id, user_id));
create policy "leave" on public.family_memberships for delete to authenticated
  using (user_id = auth.uid() and role <> 'keeper' and not private.keeps_records_in(family_id, user_id));
revoke insert, update on public.family_memberships from authenticated;  -- roles change only through the functions
revoke insert, delete on public.families from authenticated;
revoke update on public.families from authenticated;
grant update (name) on public.families to authenticated;

-- Taking over covers children and people cared for. It never opens an adult's own record.
create or replace function public.transfer_keeper(fid uuid, member uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_family_keeper(fid) then raise exception 'Only the keeper can do this'; end if;
  if member = auth.uid() or not exists (select 1 from public.family_memberships where family_id = fid and user_id = member) then
    raise exception 'That person is not a member of this family';
  end if;
  update public.family_memberships set role = 'editor', is_next_keeper = false where family_id = fid and user_id = auth.uid();
  update public.family_memberships set role = 'keeper', is_next_keeper = false where family_id = fid and user_id = member;
  insert into public.person_access (person_id, user_id, level, granted_by)
    select a.person_id, member, 'manager', auth.uid() from public.person_access a join public.people p on p.id = a.person_id
    where p.family_id = fid and p.owner_user_id is null and a.user_id = auth.uid() and a.level = 'manager'
    on conflict (person_id, user_id) do update set level = 'manager', parts = '{}', granted_by = excluded.granted_by;
end; $$;

-- A helper sees who keeps the family, not everyone's name and email
create or replace function public.family_member_names(fid uuid)
returns table (user_id uuid, display_name text, email text, role public.family_role, is_next_keeper boolean)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.display_name, u.email::text, m.role, m.is_next_keeper
  from public.family_memberships m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.user_id = m.user_id
  where m.family_id = fid and private.is_family_member(fid)
    and (private.can_edit_family(fid) or m.user_id = auth.uid() or m.role = 'keeper');
$$;

-- ---------- 11. Papers and photos ----------
-- Papers: <family>/<name>. Profile photos: <family>/photos/<person>/<name>.
create function private.photo_person(path text)
returns uuid language sql immutable set search_path = '' as $$
  select case when path ~ '^[0-9a-f-]{36}/photos/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[^/]+$' then split_part(path, '/', 3)::uuid end;
$$;
create function private.path_family(path text)
returns uuid language sql immutable set search_path = '' as $$
  select case when path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/' then split_part(path, '/', 1)::uuid end;
$$;
-- Someone who uploaded a paper keeps it only until it is on a record; after that the record decides
create function private.paper_is_on_a_record(path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.records where file_path = path);
$$;
drop policy "members read record files" on storage.objects;
drop policy "editors upload record files" on storage.objects;
drop policy "editors delete record files" on storage.objects;
create policy "open papers and photos" on storage.objects for select to authenticated using (bucket_id = 'records' and (
  exists (select 1 from public.records r where r.file_path = objects.name)
  or private.can_see_person(private.photo_person(name))
  or private.may_remove_paper(name)
  or (owner_id = auth.uid()::text and private.photo_person(name) is null and not private.paper_is_on_a_record(name))));
create policy "add papers and photos" on storage.objects for insert to authenticated with check (bucket_id = 'records' and
  case when split_part(name, '/', 2) = 'photos' then private.can_edit_person(private.photo_person(name))
    and exists (select 1 from public.people p where p.id = private.photo_person(name) and p.family_id = private.path_family(name))
  else private.keeps_records_in(private.path_family(name), auth.uid()) end);
create policy "remove papers and photos" on storage.objects for delete to authenticated using (bucket_id = 'records' and (
  private.can_edit_person(private.photo_person(name))
  or private.may_remove_paper(name)
  or (owner_id = auth.uid()::text and private.photo_person(name) is null and not private.paper_is_on_a_record(name))));

-- ---------- 12. Who may call what ----------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'private' and p.proname not in ('is_family_member', 'can_edit_family', 'is_family_keeper'))
       or (n.nspname = 'public' and p.proname in ('get_person_page', 'share_my_record', 'stop_sharing_my_record', 'add_other_parent', 'add_helper', 'end_helper'))
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    -- page_for does no checking of its own, so only the functions above may use it
    if f.proname <> 'page_for' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

commit;
