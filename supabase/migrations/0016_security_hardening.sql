-- Security hardening from the security review.

-- 1. Proof photos must be real uploads from the submitting kid's own folder.
create or replace function public.submit_chore(instance uuid, photo_path text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  inst chore_instances%rowtype;
  today date;
  sub uuid;
  taker text;
begin
  if coalesce(trim(photo_path), '') = '' then raise exception 'photo_required'; end if;
  -- Lock the row so two kids racing for a shared chore are serialized.
  select * into inst from chore_instances where id = instance for update;
  if not found or inst.family_id is distinct from my_family() then raise exception 'not_found'; end if;
  if not exists (select 1 from chore_assignees where chore_id = inst.chore_id and kid_id = me) then
    raise exception 'not_assigned';
  end if;
  today := family_today(inst.family_id);
  if today < inst.window_start or today > inst.day then raise exception 'not_today'; end if;
  if inst.status <> 'open' then
    if inst.claimed_by = me then raise exception 'already_submitted'; end if;
    if inst.claimed_by is not null then
      select display_name into taker from members where user_id = inst.claimed_by;
      raise exception 'already_taken:%', taker;
    end if;
    raise exception 'not_open';
  end if;


  -- The photo must be one this kid actually uploaded, in their own folder.
  if photo_path not like inst.family_id::text || '/' || me::text || '/%'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'proofs' and o.name = photo_path) then
    raise exception 'invalid_photo';
  end if;
  update chore_instances set status = 'pending', claimed_by = me where id = instance;
  insert into submissions(instance_id, family_id, kid_id, photo_path)
    values (instance, inst.family_id, me, photo_path) returning id into sub;
  return sub;
end $$;
revoke execute on function public.submit_chore(uuid, text) from public, anon, authenticated;
grant execute on function public.submit_chore(uuid, text) to authenticated;

-- 2. Clients may only create chore lists for today or yesterday.
create or replace function public.ensure_instances(fid uuid, d date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if fid is distinct from my_family() then raise exception 'not_your_family'; end if;
  -- The app only needs today (and yesterday, around midnight); other dates could skew stats.
  if d not between family_today(fid) - 1 and family_today(fid) then raise exception 'invalid_date'; end if;
  perform ensure_instances_internal(fid, d);
end $$;
revoke execute on function public.ensure_instances(uuid, date) from public, anon, authenticated;
grant execute on function public.ensure_instances(uuid, date) to authenticated;

-- 3. Photo uploads: images only, 5 MB max (the app sends ~200 KB JPEGs).
update storage.buckets
  set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic']
  where id = 'proofs';

-- 4. Views are read-only for signed-in users.
revoke all on public.kid_balances, public.money_owed from authenticated;
grant select on public.kid_balances, public.money_owed to authenticated;
