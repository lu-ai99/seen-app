-- SEEN v0.2: account modes, life modules, specialties, doctors, pregnancy, growth,
-- invites, keeper handover, emergency card. Every new table has RLS.

-- ---------- Profiles: how each user set up SEEN ----------
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  account_mode text not null default 'family' check (account_mode in ('personal','family')),
  modules text[] not null default '{}',          -- pregnancy, baby, travel, chronic, parent
  care_countries text[] not null default '{}',
  language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
grant select, insert, update on public.profiles to authenticated;
create policy "users read own profile" on public.profiles for select using (user_id = auth.uid());
create policy "users insert own profile" on public.profiles for insert with check (user_id = auth.uid());
create policy "users update own profile" on public.profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- People: self flag, sex, emergency details ----------
alter table public.people
  add column is_self boolean not null default false,
  add column sex text check (sex in ('female','male')),
  add column blood_type text,
  add column emergency_contact_name text,
  add column emergency_contact_phone text,
  add column emergency_notes text;

-- ---------- Doctors ("My doctors") ----------
create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  specialty text,
  clinic text,
  country text,
  phone text,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.doctors (family_id);

-- ---------- Pregnancies ----------
create table public.pregnancies (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  due_date date not null,
  status text not null default 'active' check (status in ('active','born','ended')),
  baby_person_id uuid references public.people(id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.pregnancies (person_id);

-- ---------- Records: specialty, doctor, pregnancy link ----------
alter table public.records
  add column specialty text,
  add column doctor_id uuid references public.doctors(id) on delete set null,
  add column pregnancy_id uuid references public.pregnancies(id) on delete set null;
create index on public.records (pregnancy_id);

-- ---------- Child growth ----------
create table public.growth_measurements (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5,2),
  height_cm numeric(5,1),
  head_cm numeric(4,1),
  notes text,
  created_at timestamptz not null default now()
);
create index on public.growth_measurements (person_id, measured_on);

-- ---------- Invites (shared as a link; accepted after sign-in) ----------
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  role public.family_role not null default 'viewer',
  label text,                                   -- e.g. "Karim" or "Nanny"
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  revoked boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- Share links: summary or emergency card ----------
alter table public.share_links add column kind text not null default 'summary' check (kind in ('summary','emergency'));

-- ---------- Grants + RLS for new family-owned tables ----------
grant select, insert, update, delete on public.doctors, public.pregnancies, public.growth_measurements, public.invites to authenticated;
alter table public.doctors enable row level security;
alter table public.pregnancies enable row level security;
alter table public.growth_measurements enable row level security;
alter table public.invites enable row level security;

do $$
declare t text;
begin
  foreach t in array array['doctors','pregnancies','growth_measurements'] loop
    execute format('create policy "members read %1$s" on public.%1$I for select using (private.is_family_member(family_id));', t);
    execute format('create policy "editors insert %1$s" on public.%1$I for insert with check (private.can_edit_family(family_id));', t);
    execute format('create policy "editors update %1$s" on public.%1$I for update using (private.can_edit_family(family_id)) with check (private.can_edit_family(family_id));', t);
    execute format('create policy "editors delete %1$s" on public.%1$I for delete using (private.can_edit_family(family_id));', t);
  end loop;
end $$;

create policy "keeper reads invites" on public.invites for select using (private.is_family_keeper(family_id));
create policy "keeper creates invites" on public.invites for insert with check (private.is_family_keeper(family_id));
create policy "keeper revokes invites" on public.invites for update using (private.is_family_keeper(family_id));

-- ---------- Functions ----------

-- Accept an invite link: adds the signed-in user to the family with the invite's role
create or replace function public.accept_invite(invite_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into inv from invites
   where token = invite_token and not revoked and accepted_at is null and expires_at > now()
   for update;
  if not found then raise exception 'This invite link is no longer valid'; end if;
  insert into family_memberships (family_id, user_id, role)
    values (inv.family_id, auth.uid(), inv.role)
    on conflict (family_id, user_id) do nothing;
  update invites set accepted_by = auth.uid(), accepted_at = now() where id = inv.id;
  return inv.family_id;
end; $$;
revoke execute on function public.accept_invite(text) from public, anon;
grant execute on function public.accept_invite(text) to authenticated;

-- Keeper picks who takes over (only one next keeper per family)
create or replace function public.set_next_keeper(fid uuid, member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not private.is_family_keeper(fid) then raise exception 'Only the keeper can do this'; end if;
  update family_memberships set is_next_keeper = (user_id = member) where family_id = fid;
end; $$;
revoke execute on function public.set_next_keeper(uuid, uuid) from public, anon;
grant execute on function public.set_next_keeper(uuid, uuid) to authenticated;

-- Keeper hands the keeper role to another member (keeper becomes an editor)
create or replace function public.transfer_keeper(fid uuid, member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not private.is_family_keeper(fid) then raise exception 'Only the keeper can do this'; end if;
  if not exists (select 1 from family_memberships where family_id = fid and user_id = member) then
    raise exception 'That person is not a member of this family';
  end if;
  update family_memberships set role = 'editor', is_next_keeper = false where family_id = fid and user_id = auth.uid();
  update family_memberships set role = 'keeper', is_next_keeper = false where family_id = fid and user_id = member;
end; $$;
revoke execute on function public.transfer_keeper(uuid, uuid) from public, anon;
grant execute on function public.transfer_keeper(uuid, uuid) to authenticated;

-- Members can see each other's display names (only within families they share)
create or replace function public.family_member_names(fid uuid)
returns table (user_id uuid, display_name text, email text, role public.family_role, is_next_keeper boolean)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.display_name, u.email::text, m.role, m.is_next_keeper
  from family_memberships m
  join auth.users u on u.id = m.user_id
  left join profiles p on p.user_id = m.user_id
  where m.family_id = fid and private.is_family_member(fid);
$$;
revoke execute on function public.family_member_names(uuid) from public, anon;
grant execute on function public.family_member_names(uuid) to authenticated;

-- Shared link reader: summary (48h) or emergency card (essentials only)
create or replace function public.get_shared_summary(share_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare link share_links%rowtype; result jsonb;
begin
  select * into link from share_links
   where token = share_token and not revoked and expires_at > now();
  if not found then return null; end if;

  if link.kind = 'emergency' then
    select jsonb_build_object(
      'kind', 'emergency',
      'expires_at', link.expires_at,
      'person', (select jsonb_build_object('full_name', full_name, 'birth_date', birth_date, 'blood_type', blood_type,
                   'emergency_contact_name', emergency_contact_name, 'emergency_contact_phone', emergency_contact_phone,
                   'emergency_notes', emergency_notes) from people where id = link.person_id),
      'conditions', coalesce((select jsonb_agg(jsonb_build_object('name', name)) from conditions where person_id = link.person_id), '[]'::jsonb),
      'allergies', coalesce((select jsonb_agg(jsonb_build_object('substance', substance, 'reaction', reaction)) from allergies where person_id = link.person_id), '[]'::jsonb),
      'medications', coalesce((select jsonb_agg(jsonb_build_object('local_name', local_name, 'generic_name', generic_name, 'strength', strength)) from medications where person_id = link.person_id and is_current), '[]'::jsonb)
    ) into result;
    return result;
  end if;

  select jsonb_build_object(
    'kind', 'summary',
    'expires_at', link.expires_at,
    'person', (select to_jsonb(p) - 'family_id' from people p where p.id = link.person_id),
    'conditions', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'since', since)) from conditions where person_id = link.person_id), '[]'::jsonb),
    'allergies', coalesce((select jsonb_agg(jsonb_build_object('substance', substance, 'reaction', reaction)) from allergies where person_id = link.person_id), '[]'::jsonb),
    'medications', coalesce((select jsonb_agg(jsonb_build_object('local_name', local_name, 'generic_name', generic_name, 'strength', strength, 'country', country)) from medications where person_id = link.person_id and is_current), '[]'::jsonb),
    'records', coalesce((select jsonb_agg(jsonb_build_object('type', type, 'title', title, 'record_date', record_date, 'country', country, 'provider', provider, 'notes', notes, 'specialty', specialty) order by record_date desc nulls last) from records where person_id = link.person_id), '[]'::jsonb)
  ) into result;
  return result;
end; $$;
revoke execute on function public.get_shared_summary(text) from public;
grant execute on function public.get_shared_summary(text) to anon, authenticated;

-- Existing users: give them a profile so the new home works
insert into public.profiles (user_id, account_mode, modules)
  select id, 'family', '{}' from auth.users on conflict (user_id) do nothing;
