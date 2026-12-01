begin;

create table if not exists public.rota81_agency_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  agency_name text not null check (char_length(btrim(agency_name)) between 1 and 150),
  city text not null check (char_length(btrim(city)) between 1 and 80),
  contact_name text not null check (char_length(btrim(contact_name)) between 1 and 120),
  phone text not null check (char_length(btrim(phone)) between 1 and 40),
  updated_at timestamptz not null default now()
);

alter table public.rota81_agency_profiles enable row level security;
revoke all on public.rota81_agency_profiles from public, anon, authenticated;
grant select, insert, update on public.rota81_agency_profiles to authenticated;

drop policy if exists "Agencies manage their own profile" on public.rota81_agency_profiles;
create policy "Agencies manage their own profile" on public.rota81_agency_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;
