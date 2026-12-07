begin;

-- Enable this identity only through server-managed Auth app_metadata.
-- Restrictive policies also apply when other policies allow authenticated users.
create policy "backup reader can read hotel photos"
on storage.objects for select to authenticated
using (
  bucket_id = 'hotel-photos'
  and auth.jwt() -> 'app_metadata' ->> 'rota81_backup_reader' = 'true'
);

create policy "backup reader limited to hotel photos"
on storage.objects as restrictive for select to authenticated
using (
  not coalesce(auth.jwt() -> 'app_metadata' ->> 'rota81_backup_reader' = 'true', false)
  or bucket_id = 'hotel-photos'
);

create policy "backup reader cannot insert objects"
on storage.objects as restrictive for insert to authenticated
with check (
  not coalesce(auth.jwt() -> 'app_metadata' ->> 'rota81_backup_reader' = 'true', false)
);

create policy "backup reader cannot update objects"
on storage.objects as restrictive for update to authenticated
using (
  not coalesce(auth.jwt() -> 'app_metadata' ->> 'rota81_backup_reader' = 'true', false)
)
with check (
  not coalesce(auth.jwt() -> 'app_metadata' ->> 'rota81_backup_reader' = 'true', false)
);

create policy "backup reader cannot delete objects"
on storage.objects as restrictive for delete to authenticated
using (
  not coalesce(auth.jwt() -> 'app_metadata' ->> 'rota81_backup_reader' = 'true', false)
);

commit;
