-- Rota81 customer hotel catalog and availability requests.
-- Hotel photos stay in the site's public/hotels directory. Only image_path is stored here.

create table if not exists public.rota81_staff_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.rota81_is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.rota81_staff_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.rota81_is_staff() from public, anon;
grant execute on function public.rota81_is_staff() to authenticated;

create table if not exists public.rota81_hotels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  address text not null default '',
  phone text not null default '',
  website text not null default '',
  description text not null default '',
  image_path text not null default '',
  published boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.rota81_hotels
  add column if not exists lat double precision,
  add column if not exists lng double precision;

create table if not exists public.rota81_hotel_contract_rates (
  id uuid primary key default gen_random_uuid(),
  hotel_id uuid not null references public.rota81_hotels (id) on delete cascade,
  room_type text not null,
  board text not null default 'BB',
  price numeric(12,2) not null check (price >= 0),
  currency text not null default 'TRY' check (currency in ('TRY', 'EUR', 'USD')),
  pricing_unit text not null default 'room-night' check (pricing_unit in ('room-night', 'person-night')),
  valid_from date not null,
  valid_to date not null,
  allotment integer check (allotment is null or allotment >= 0),
  release_date date,
  updated_at timestamptz not null default now(),
  check (valid_to >= valid_from)
);

create table if not exists public.rota81_hotel_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  customer_name text not null default '',
  customer_email text not null default '',
  customer_phone text not null default '',
  hotel_id uuid not null references public.rota81_hotels (id) on delete restrict,
  check_in date not null,
  check_out date not null,
  adults integer not null default 1 check (adults > 0),
  children integer not null default 0 check (children >= 0),
  room_plan jsonb not null default '[]'::jsonb,
  tour_title text not null default '',
  route_summary jsonb not null default '[]'::jsonb,
  customer_note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'available', 'alternative', 'unavailable')),
  staff_response text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (check_out > check_in)
);

alter table public.rota81_staff_users enable row level security;
alter table public.rota81_hotels enable row level security;
alter table public.rota81_hotel_contract_rates enable row level security;
alter table public.rota81_hotel_requests enable row level security;

revoke all on public.rota81_staff_users from anon, authenticated;
revoke all on public.rota81_hotels from anon, authenticated;
revoke all on public.rota81_hotel_contract_rates from anon, authenticated;
revoke all on public.rota81_hotel_requests from anon, authenticated;
grant select on public.rota81_hotels to authenticated;
grant insert, update, delete on public.rota81_hotels to authenticated;
grant select, insert, update, delete on public.rota81_hotel_contract_rates to authenticated;
grant select, insert, update on public.rota81_hotel_requests to authenticated;

drop policy if exists "Published hotels are visible to members" on public.rota81_hotels;
create policy "Published hotels are visible to members" on public.rota81_hotels
  for select to authenticated using (published or (select public.rota81_is_staff()));
drop policy if exists "Staff manage hotels" on public.rota81_hotels;
create policy "Staff manage hotels" on public.rota81_hotels
  for all to authenticated using ((select public.rota81_is_staff()))
  with check ((select public.rota81_is_staff()));

drop policy if exists "Staff manage contract rates" on public.rota81_hotel_contract_rates;
create policy "Staff manage contract rates" on public.rota81_hotel_contract_rates
  for all to authenticated using ((select public.rota81_is_staff()))
  with check ((select public.rota81_is_staff()));

drop policy if exists "Members read own hotel requests or staff read all" on public.rota81_hotel_requests;
create policy "Members read own hotel requests or staff read all" on public.rota81_hotel_requests
  for select to authenticated using (user_id = (select auth.uid()) or (select public.rota81_is_staff()));
drop policy if exists "Members submit own hotel requests" on public.rota81_hotel_requests;
create policy "Members submit own hotel requests" on public.rota81_hotel_requests
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and exists (select 1 from public.rota81_hotels h where h.id = hotel_id and h.published)
  );
drop policy if exists "Staff respond to hotel requests" on public.rota81_hotel_requests;
create policy "Staff respond to hotel requests" on public.rota81_hotel_requests
  for update to authenticated using ((select public.rota81_is_staff()))
  with check ((select public.rota81_is_staff()));

-- Run once after staff accounts are registered, replacing the email:
-- insert into public.rota81_staff_users (user_id)
-- select id from auth.users where email = 'staff@example.com'
-- on conflict (user_id) do nothing;
