-- Family photos shared to the kitchen screen. Parents' photos are live at once; kids' photos
-- wait for a parent's approval. Files live in the private 'family-photos' bucket:
--   family-photos/{family_id}/{uploader_id}/{uuid}.jpg
-- The kitchen account is read-only: it can see approved, non-hidden photos and nothing else.

create table public.family_photos (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  photo_path text not null unique,
  status text not null check (status in ('pending', 'approved', 'declined')),
  hidden boolean not null default false,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default app_now()
);
create index family_photos_family_status on public.family_photos (family_id, status);

alter table public.family_photos enable row level security;
-- Reads only; every write goes through the RPCs below.
revoke all on public.family_photos from anon, authenticated;
grant select on public.family_photos to authenticated;

create policy family_photos_select on public.family_photos for select to authenticated
  using (
    family_id = my_family()
    and (
      is_parent()
      or (my_role() = 'kid' and uploaded_by = auth.uid())
      or (my_role() = 'kitchen' and status = 'approved' and not hidden)
    )
  );

-- Private bucket, same upload limits as 'proofs' (0016). Approved photos are never auto-deleted.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-photos', 'family-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Parents and kids upload into their own folder; the kitchen cannot upload.
create policy family_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'family-photos'
    and my_role() in ('parent', 'kid')
    and (storage.foldername(name))[1] = my_family()::text
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy family_photos_select_files on storage.objects for select to authenticated
  using (
    bucket_id = 'family-photos'
    and (storage.foldername(name))[1] = my_family()::text
    and (
      is_parent()
      or (my_role() = 'kid' and (storage.foldername(name))[2] = auth.uid()::text)
      or (my_role() = 'kitchen' and exists (
        select 1 from public.family_photos p
        where p.photo_path = name and p.family_id = my_family() and p.status = 'approved' and not p.hidden))
    )
  );

-- Removing the file after delete_photo: only once no row references it. The kitchen never deletes.
create policy family_photos_delete_files on storage.objects for delete to authenticated
  using (
    bucket_id = 'family-photos'
    and (storage.foldername(name))[1] = my_family()::text
    and (is_parent() or (my_role() = 'kid' and (storage.foldername(name))[2] = auth.uid()::text))
    and not exists (select 1 from public.family_photos p where p.photo_path = storage.objects.name)
  );

-- The path must be a real upload in the caller's own folder of the family-photos bucket.
create or replace function public.check_family_photo_path(fid uuid, path text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(trim(path), '') = '' then raise exception 'invalid_photo'; end if;
  if path not like fid::text || '/' || auth.uid()::text || '/%'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'family-photos' and o.name = path) then
    raise exception 'invalid_photo';
  end if;
end $$;

-- A kid shares a photo; it waits for a parent.
create or replace function public.share_photo(photo_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := my_family();
  new_id uuid;
begin
  if my_role() is distinct from 'kid' then raise exception 'kids_only'; end if;
  perform check_family_photo_path(fid, photo_path);
  begin
    insert into family_photos(family_id, uploaded_by, photo_path, status)
      values (fid, auth.uid(), photo_path, 'pending') returning id into new_id;
  exception when unique_violation then raise exception 'invalid_photo';
  end;
  return new_id;
end $$;

-- A parent adds a photo; it is live at once.
create or replace function public.add_photo(photo_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  new_id uuid;
begin
  perform check_family_photo_path(fid, photo_path);
  begin
    insert into family_photos(family_id, uploaded_by, photo_path, status, decided_by, decided_at)
      values (fid, auth.uid(), photo_path, 'approved', auth.uid(), app_now()) returning id into new_id;
  exception when unique_violation then raise exception 'invalid_photo';
  end;
  return new_id;
end $$;

create or replace function public.decide_photo(photo uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  p family_photos%rowtype;
begin
  select * into p from family_photos where id = photo and family_id = fid for update;
  if not found then raise exception 'not_found'; end if;
  if p.status <> 'pending' then raise exception 'not_pending'; end if;
  update family_photos
    set status = case when approve then 'approved' else 'declined' end,
        decided_by = auth.uid(), decided_at = app_now()
    where id = photo;
end $$;

create or replace function public.set_photo_hidden(photo uuid, hidden boolean) returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid := require_parent();
begin
  update family_photos set hidden = set_photo_hidden.hidden where id = photo and family_id = fid;
  if not found then raise exception 'not_found'; end if;
end $$;

-- A parent can delete any of the family's photos; a kid only their own pending one.
-- Returns the storage path so the client can remove the file.
create or replace function public.delete_photo(photo uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  p family_photos%rowtype;
begin
  select * into p from family_photos where id = photo and family_id = my_family() for update;
  if not found then raise exception 'not_found'; end if;
  if not (is_parent() or (my_role() = 'kid' and p.uploaded_by = auth.uid() and p.status = 'pending')) then
    raise exception 'not_found';
  end if;
  delete from family_photos where id = photo;
  return p.photo_path;
end $$;

revoke execute on function public.check_family_photo_path(uuid, text), public.share_photo(text), public.add_photo(text),
  public.decide_photo(uuid, boolean), public.set_photo_hidden(uuid, boolean), public.delete_photo(uuid) from public, anon, authenticated;
grant execute on function public.share_photo(text), public.add_photo(text), public.decide_photo(uuid, boolean),
  public.set_photo_hidden(uuid, boolean), public.delete_photo(uuid) to authenticated;

-- Notifications: new events photo_pending / photo_decided.
create or replace function public.push_event(tbl text, op text, old_status text, new_status text) returns text
language sql immutable as $$
  select case
    when op = 'INSERT' and new_status = 'pending' then
      case tbl when 'submissions' then 'submission_pending' when 'redemptions' then 'redemption_pending'
               when 'family_photos' then 'photo_pending' end
    when op = 'UPDATE' and old_status = 'pending' and new_status <> 'pending' then
      case tbl when 'submissions' then 'submission_decided' when 'redemptions' then 'redemption_decided'
               when 'family_photos' then 'photo_decided' end
  end
$$;
revoke execute on function public.push_event(text, text, text, text) from public, anon, authenticated;

-- Same as 0015, plus the two photo events.
create or replace function public.notification_targets(event text, row_id uuid)
returns table (user_id uuid, title text, body text, url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if event in ('submission_pending', 'submission_decided') then
    return query
      with s as (
        select sb.*, ci.title as chore, coalesce(ci.title_es, ci.title) as chore_es, ci.stars, m.display_name as kid_name, m.language as kid_lang
        from submissions sb join chore_instances ci on ci.id = sb.instance_id join members m on m.user_id = sb.kid_id
        where sb.id = row_id
      )
      select p.user_id,
             s.kid_name || case when p.language = 'es' then ' envió una foto' else ' sent a photo' end,
             case when p.language = 'es' then s.chore_es else s.chore end, '#/parent'
        from s join members p on p.family_id = s.family_id and p.role = 'parent'
        where event = 'submission_pending' and s.status = 'pending'
      union all
      select s.kid_id,
             case
               when s.status = 'approved' and s.kid_lang = 'es' then '¡Aprobada! +' || s.stars || ' ⭐'
               when s.status = 'approved' then 'Approved! +' || s.stars || ' ⭐'
               when s.kid_lang = 'es' then 'Devuelta: ' || s.chore_es
               else 'Sent back: ' || s.chore
             end,
             case when s.status <> 'approved' then coalesce(s.note, '') when s.kid_lang = 'es' then s.chore_es else s.chore end,
             '#/kid'
        from s where event = 'submission_decided' and s.status in ('approved', 'rejected');
  elsif event in ('redemption_pending', 'redemption_decided') then
    return query
      with r as (
        select rd.*, coalesce(rd.title_es, rd.title) as what_es, m.display_name as kid_name, m.language as kid_lang
        from redemptions rd join members m on m.user_id = rd.kid_id
        where rd.id = row_id
      )
      select p.user_id,
             r.kid_name || case when p.language = 'es' then ' quiere: ' else ' wants: ' end
               || case when r.kind = 'cash' then (case when p.language = 'es' then 'Cobrar ' else 'Cash out ' end) || money_text(r.cents) when p.language = 'es' then r.what_es else r.title end,
             r.stars || ' ⭐', '#/parent'
        from r join members p on p.family_id = r.family_id and p.role = 'parent'
        where event = 'redemption_pending' and r.status = 'pending'
      union all
      select r.kid_id,
             case
               when r.status = 'approved' and r.kid_lang = 'es' then '¡Sí! '
               when r.status = 'approved' then 'Yes! '
               when r.kid_lang = 'es' then 'Esta vez no: '
               else 'Not this time: '
             end
               || case when r.kind = 'cash' then (case when r.kid_lang = 'es' then 'Cobrar ' else 'Cash out ' end) || money_text(r.cents) when r.kid_lang = 'es' then r.what_es else r.title end,
             '', '#/kid/rewards'
        from r where event = 'redemption_decided' and r.status in ('approved', 'declined');
  elsif event in ('photo_pending', 'photo_decided') then
    return query
      with f as (
        select fp.*, m.display_name as kid_name, m.language as kid_lang
        from family_photos fp join members m on m.user_id = fp.uploaded_by
        where fp.id = row_id and m.role = 'kid'
      )
      select p.user_id,
             f.kid_name || case when p.language = 'es' then ' compartió una foto' else ' shared a photo' end,
             ''::text, '#/parent'
        from f join members p on p.family_id = f.family_id and p.role = 'parent'
        where event = 'photo_pending' and f.status = 'pending'
      union all
      select f.uploaded_by,
             case
               when f.status = 'approved' and f.kid_lang = 'es' then 'Foto aprobada'
               when f.status = 'approved' then 'Photo approved'
               when f.kid_lang = 'es' then 'Foto no aprobada'
               else 'Photo not approved'
             end,
             ''::text, '#/kid/photos'
        from f where event = 'photo_decided' and f.status in ('approved', 'declined');
  end if;
end $$;
revoke execute on function public.notification_targets(text, uuid) from public, anon, authenticated;
grant execute on function public.notification_targets(text, uuid) to service_role;

-- Cleanup for the purge-photos Edge Function (service role only).
-- Declined photos go 7 days after the decision; approved photos are kept until a parent deletes them.
create or replace function public.declined_photos_to_purge() returns table (id uuid, photo_path text)
language sql stable security definer set search_path = public as $$
  select p.id, p.photo_path from family_photos p
  where p.status = 'declined' and p.decided_at < app_now() - interval '7 days'
  order by p.decided_at
  limit 1000
$$;

create or replace function public.delete_family_photo_rows(ids uuid[]) returns void
language sql security definer set search_path = public as $$
  delete from family_photos where id = any (ids) and status = 'declined'
$$;

-- Uploads no row points at (the share failed after the upload).
create or replace function public.orphan_family_photos() returns table (name text)
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'family-photos'
    and o.created_at < app_now() - interval '1 day'
    and not exists (select 1 from public.family_photos p where p.photo_path = o.name)
  order by o.created_at
  limit 1000
$$;

revoke execute on function public.declined_photos_to_purge(), public.delete_family_photo_rows(uuid[]),
  public.orphan_family_photos() from public, anon, authenticated;
grant execute on function public.declined_photos_to_purge(), public.delete_family_photo_rows(uuid[]),
  public.orphan_family_photos() to service_role;
