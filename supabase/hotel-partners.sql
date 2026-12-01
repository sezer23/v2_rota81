-- Apply after hotel-platform.sql. Existing hotels and rates stay in place.
begin;

create table if not exists public.rota81_hotel_partners (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hotel_id uuid unique references public.rota81_hotels (id) on delete restrict,
  hotel_name text not null check (char_length(btrim(hotel_name)) between 1 and 150),
  city text not null check (char_length(btrim(city)) between 1 and 80),
  contact_name text not null check (char_length(btrim(contact_name)) between 1 and 120),
  contact_email text not null check (char_length(contact_email) between 1 and 254),
  contact_phone text not null check (char_length(btrim(contact_phone)) between 1 and 40),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text not null default '',
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check ((status = 'approved') = (hotel_id is not null))
);

alter table public.rota81_hotel_partners enable row level security;
revoke all on public.rota81_hotel_partners from public, anon, authenticated;
grant select on public.rota81_hotel_partners to authenticated;

drop policy if exists "Partners read own application or staff read all" on public.rota81_hotel_partners;
create policy "Partners read own application or staff read all" on public.rota81_hotel_partners
  for select to authenticated using (user_id = (select auth.uid()) or (select public.rota81_is_staff()));

drop policy if exists "Partners read their linked hotel" on public.rota81_hotels;
create policy "Partners read their linked hotel" on public.rota81_hotels
  for select to authenticated using (
    exists (select 1 from public.rota81_hotel_partners p
      where p.hotel_id = rota81_hotels.id and p.user_id = (select auth.uid()) and p.status = 'approved')
  );

create or replace function public.rota81_submit_hotel_partner(
  p_hotel_name text, p_city text, p_contact_name text, p_contact_phone text
) returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  applicant uuid := auth.uid();
  applicant_email text;
begin
  if applicant is null then
    raise exception 'Başvuru için giriş yapın.';
  end if;
  select email into applicant_email from auth.users
    where id = applicant and email_confirmed_at is not null;
  if coalesce(applicant_email, '') = '' then
    raise exception 'Başvuru için e-posta adresinizi doğrulayın.';
  end if;

  insert into public.rota81_hotel_partners as partner
    (user_id, hotel_name, city, contact_name, contact_email, contact_phone)
  values (applicant, btrim(p_hotel_name), btrim(p_city), btrim(p_contact_name), applicant_email, btrim(p_contact_phone))
  on conflict (user_id) do update set
    hotel_name = excluded.hotel_name, city = excluded.city,
    contact_name = excluded.contact_name, contact_email = excluded.contact_email,
    contact_phone = excluded.contact_phone, status = 'pending',
    review_note = '', submitted_at = now(), reviewed_at = null
  where partner.status = 'rejected';
  if not found then
    raise exception 'Bu hesapta zaten açık veya onaylanmış bir başvuru var.';
  end if;
end;
$$;

create or replace function public.rota81_review_hotel_partner(
  p_user_id uuid, p_submitted_at timestamptz, p_decision text, p_hotel_id uuid, p_note text
) returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  application public.rota81_hotel_partners%rowtype;
  target_hotel uuid := p_hotel_id;
  note text := coalesce(btrim(p_note), '');
begin
  if not public.rota81_is_staff() then
    raise exception 'Başvuruları yalnızca Rota81 personeli inceleyebilir.';
  end if;

  select * into application from public.rota81_hotel_partners where user_id = p_user_id for update;
  if not found or application.status <> 'pending' or application.submitted_at is distinct from p_submitted_at then
    raise exception 'Başvuru değişmiş. Başvuru listesini yenileyin.';
  end if;

  if p_decision = 'reject' then
    if char_length(note) not between 1 and 1000 then
      raise exception 'Ret gerekçesi 1 ile 1000 karakter arasında olmalı.';
    end if;
    update public.rota81_hotel_partners
      set status = 'rejected', review_note = note, reviewed_at = now()
      where user_id = p_user_id;
    return;
  end if;
  if p_decision is distinct from 'approve' then
    raise exception 'Geçersiz başvuru kararı.';
  end if;

  if target_hotel is null then
    -- Serialize the duplicate check with concurrent catalogue changes.
    lock table public.rota81_hotels in share row exclusive mode;
    if exists (select 1 from public.rota81_hotels
      where lower(btrim(name)) = lower(application.hotel_name) and lower(btrim(city)) = lower(application.city)) then
      raise exception 'Katalogda bu isim ve şehirle kayıt var. Mevcut oteli seçin.';
    end if;
    insert into public.rota81_hotels (name, city, published)
      values (application.hotel_name, application.city, false) returning id into target_hotel;
  else
    perform 1 from public.rota81_hotels where id = target_hotel for update;
    if not found then
      raise exception 'Seçilen otel bulunamadı.';
    end if;
    if exists (select 1 from public.rota81_hotel_partners where hotel_id = target_hotel) then
      raise exception 'Bu otel zaten bir hesaba bağlı.';
    end if;
  end if;

  update public.rota81_hotel_partners
    set status = 'approved', hotel_id = target_hotel, review_note = '', reviewed_at = now()
    where user_id = p_user_id;
end;
$$;

revoke all on function public.rota81_submit_hotel_partner(text, text, text, text) from public, anon, authenticated;
revoke all on function public.rota81_review_hotel_partner(uuid, timestamptz, text, uuid, text) from public, anon, authenticated;
grant execute on function public.rota81_submit_hotel_partner(text, text, text, text) to authenticated;
grant execute on function public.rota81_review_hotel_partner(uuid, timestamptz, text, uuid, text) to authenticated;

commit;
