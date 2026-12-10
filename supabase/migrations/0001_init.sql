-- SEEN: initial schema
-- Every table is protected by row-level security (RLS):
-- a signed-in user can only read or change data of families they belong to.

create extension if not exists pgcrypto with schema extensions;

-- ---------- Types ----------
create type public.family_role as enum ('keeper', 'editor', 'viewer');
create type public.record_type as enum ('lab', 'visit', 'surgery', 'vaccine', 'prescription', 'imaging', 'other');

-- ---------- Tables ----------
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.family_memberships (
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.family_role not null default 'viewer',
  is_next_keeper boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

-- People whose health is tracked (may or may not have their own login)
create table public.people (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 120),
  relationship text,
  birth_date date,
  home_country text,
  created_at timestamptz not null default now()
);

create table public.records (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  type public.record_type not null default 'other',
  title text not null check (char_length(title) between 1 and 200),
  record_date date,
  country text,
  provider text,
  notes text,
  original_language text,
  file_path text,            -- path inside the private "records" storage bucket
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.medications (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  local_name text not null,   -- name as written on the original prescription
  country text,
  generic_name text,          -- equivalent generic name (to be confirmed by a pharmacist)
  strength text,
  is_current boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.conditions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  name text not null,
  since text,
  created_at timestamptz not null default now()
);

create table public.allergies (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  substance text not null,
  reaction text,
  created_at timestamptz not null default now()
);

-- Expiring links that let a doctor view ONE person's summary
create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  expires_at timestamptz not null default now() + interval '48 hours',
  revoked boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Consent to the terms and privacy policy, per user and version
create table public.consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, version)
);

create index on public.people (family_id);
create index on public.records (person_id, record_date desc);
create index on public.medications (person_id);
create index on public.conditions (person_id);
create index on public.allergies (person_id);
create index on public.share_links (token);

-- ---------- Helper functions ----------
create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from family_memberships where family_id = fid and user_id = auth.uid());
$$;

create or replace function public.can_edit_family(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from family_memberships
                 where family_id = fid and user_id = auth.uid() and role in ('keeper','editor'));
$$;

create or replace function public.is_family_keeper(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from family_memberships
                 where family_id = fid and user_id = auth.uid() and role = 'keeper');
$$;

-- Creates a family and makes the caller its keeper, in one step
create or replace function public.create_family(family_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into families (name, created_by) values (family_name, auth.uid()) returning id into fid;
  insert into family_memberships (family_id, user_id, role) values (fid, auth.uid(), 'keeper');
  return fid;
end; $$;

-- Public read of a shared summary by token (only if not expired or revoked)
create or replace function public.get_shared_summary(share_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare link share_links%rowtype; result jsonb;
begin
  select * into link from share_links
   where token = share_token and not revoked and expires_at > now();
  if not found then return null; end if;

  select jsonb_build_object(
    'expires_at', link.expires_at,
    'person', (select to_jsonb(p) - 'family_id' from people p where p.id = link.person_id),
    'conditions', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'since', since)) from conditions where person_id = link.person_id), '[]'::jsonb),
    'allergies', coalesce((select jsonb_agg(jsonb_build_object('substance', substance, 'reaction', reaction)) from allergies where person_id = link.person_id), '[]'::jsonb),
    'medications', coalesce((select jsonb_agg(jsonb_build_object('local_name', local_name, 'generic_name', generic_name, 'strength', strength, 'country', country)) from medications where person_id = link.person_id and is_current), '[]'::jsonb),
    'records', coalesce((select jsonb_agg(jsonb_build_object('type', type, 'title', title, 'record_date', record_date, 'country', country, 'provider', provider, 'notes', notes) order by record_date desc nulls last) from records where person_id = link.person_id), '[]'::jsonb)
  ) into result;
  return result;
end; $$;

grant execute on function public.get_shared_summary(text) to anon, authenticated;
grant execute on function public.create_family(text) to authenticated;

-- ---------- API access (explicit; RLS below still decides which rows) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.families, public.family_memberships, public.people, public.records,
  public.medications, public.conditions, public.allergies, public.share_links, public.consents
  to authenticated;
-- anon (not signed in) gets no table access; doctors read shared summaries only via get_shared_summary()

-- ---------- Row-level security ----------
alter table public.families enable row level security;
alter table public.family_memberships enable row level security;
alter table public.people enable row level security;
alter table public.records enable row level security;
alter table public.medications enable row level security;
alter table public.conditions enable row level security;
alter table public.allergies enable row level security;
alter table public.share_links enable row level security;
alter table public.consents enable row level security;

create policy "members read family" on public.families for select using (public.is_family_member(id));
create policy "keeper updates family" on public.families for update using (public.is_family_keeper(id));

create policy "members read memberships" on public.family_memberships for select using (public.is_family_member(family_id));
create policy "keeper manages memberships" on public.family_memberships for all
  using (public.is_family_keeper(family_id)) with check (public.is_family_keeper(family_id));

-- Same pattern for every family-owned table: members read, keepers/editors write
do $$
declare t text;
begin
  foreach t in array array['people','records','medications','conditions','allergies'] loop
    execute format('create policy "members read %1$s" on public.%1$I for select using (public.is_family_member(family_id));', t);
    execute format('create policy "editors insert %1$s" on public.%1$I for insert with check (public.can_edit_family(family_id));', t);
    execute format('create policy "editors update %1$s" on public.%1$I for update using (public.can_edit_family(family_id)) with check (public.can_edit_family(family_id));', t);
    execute format('create policy "editors delete %1$s" on public.%1$I for delete using (public.can_edit_family(family_id));', t);
  end loop;
end $$;

create policy "members read share links" on public.share_links for select using (public.is_family_member(family_id));
create policy "editors create share links" on public.share_links for insert with check (public.can_edit_family(family_id));
create policy "editors revoke share links" on public.share_links for update using (public.can_edit_family(family_id));

create policy "users read own consents" on public.consents for select using (user_id = auth.uid());
create policy "users add own consents" on public.consents for insert with check (user_id = auth.uid());
create policy "users update own consents" on public.consents for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Private storage for original documents ----------
insert into storage.buckets (id, name, public) values ('records', 'records', false)
  on conflict (id) do nothing;

-- Files are stored as <family_id>/<uuid>-<filename>
create policy "members read record files" on storage.objects for select
  using (bucket_id = 'records' and public.is_family_member((split_part(name, '/', 1))::uuid));
create policy "editors upload record files" on storage.objects for insert
  with check (bucket_id = 'records' and public.can_edit_family((split_part(name, '/', 1))::uuid));
create policy "editors delete record files" on storage.objects for delete
  using (bucket_id = 'records' and public.can_edit_family((split_part(name, '/', 1))::uuid));
