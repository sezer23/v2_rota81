begin;

alter table public.rota81_admin_logs
  add column identity_snapshot jsonb;

-- Audit writers already run with the rights needed to read hotels and profiles.
-- Keep this trigger invoker-rights and leave the audit table policies intact.
create function public.rota81_capture_audit_identities()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  with recursive payloads(body) as (
    select payload
    from (values (new.old_data), (new.new_data)) as inputs(payload)
    union all
    select field.value
    from payloads
    cross join lateral jsonb_each(
      case when jsonb_typeof(body) = 'object' then body else '{}'::jsonb end
    ) as field
    where jsonb_typeof(field.value) = 'object'
  ), raw_refs(kind, raw_id) as (
    values ('hotel', new.target_hotel_id::text),
           ('person', new.admin_id::text),
           ('person', new.target_user_id::text)
    union all
    select case when field.key in ('hotel_id', 'target_hotel_id')
                then 'hotel' else 'person' end,
           field.value #>> '{}'
    from payloads
    cross join lateral jsonb_each(
      case when jsonb_typeof(body) = 'object' then body else '{}'::jsonb end
    ) as field
    where field.key in ('hotel_id', 'target_hotel_id', 'admin_id', 'reviewed_by',
                        'user_id', 'target_user_id', 'uploaded_by')
      and jsonb_typeof(field.value) = 'string'
  ), refs as (
    select distinct kind,
      case when raw_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
           then raw_id::uuid end as id
    from raw_refs
  ), hotel_names as (
    select refs.id, coalesce(
      nullif(btrim(hotel.name), ''),
      case when new.action = 'delete_hotel' and refs.id = new.target_hotel_id
           then nullif(btrim(new.old_data ->> 'name'), '') end
    ) as name
    from refs
    left join public.rota81_hotels as hotel on hotel.id = refs.id
    where refs.kind = 'hotel' and refs.id is not null
  )
  select jsonb_build_object(
    'hotels', coalesce((
      select jsonb_object_agg(id, name) from hotel_names where name is not null
    ), '{}'::jsonb),
    'people', coalesce((
      select jsonb_object_agg(profile.user_id, btrim(profile.full_name))
      from refs
      join public.rota81_user_profiles as profile on profile.user_id = refs.id
      where refs.kind = 'person' and nullif(btrim(profile.full_name), '') is not null
    ), '{}'::jsonb)
  ) into new.identity_snapshot;

  return new;
end;
$$;

revoke all on function public.rota81_capture_audit_identities() from public, anon, authenticated;

create trigger rota81_capture_audit_identities
before insert on public.rota81_admin_logs
for each row execute function public.rota81_capture_audit_identities();

commit;
