-- Private bucket for proof photos: proofs/{family_id}/{kid_id}/{uuid}.jpg

insert into storage.buckets (id, name, public) values ('proofs', 'proofs', false)
on conflict (id) do nothing;

create policy proofs_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'proofs'
    and my_role() = 'kid'
    and (storage.foldername(name))[1] = my_family()::text
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy proofs_select on storage.objects for select to authenticated
  using (
    bucket_id = 'proofs'
    and (storage.foldername(name))[1] = my_family()::text
    and (is_parent() or (storage.foldername(name))[2] = auth.uid()::text)
  );

-- Used by the purge-photos Edge Function (service role only).
create or replace function public.photos_to_purge() returns table (submission_id uuid, photo_path text)
language sql stable security definer set search_path = public as $$
  select id, photo_path from submissions
  where decided_at < app_now() - interval '30 days' and photo_deleted_at is null and photo_path is not null
  order by decided_at
  limit 1000
$$;

create or replace function public.mark_photos_purged(ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update submissions set photo_deleted_at = app_now() where id = any (ids)
$$;

revoke execute on function public.photos_to_purge(), public.mark_photos_purged(uuid[]) from public, anon, authenticated;
grant execute on function public.photos_to_purge(), public.mark_photos_purged(uuid[]) to service_role;
