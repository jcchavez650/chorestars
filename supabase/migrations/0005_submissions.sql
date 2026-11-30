-- Kids submit photo proof; parents approve (stars added) or send back.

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

  update chore_instances set status = 'pending', claimed_by = me where id = instance;
  insert into submissions(instance_id, family_id, kid_id, photo_path)
    values (instance, inst.family_id, me, photo_path) returning id into sub;
  return sub;
end $$;

-- Shared by approvals and overrides: approve an instance for a kid and pay the stars.
create or replace function public.approve_instance_internal(instance uuid, kid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare inst chore_instances%rowtype;
begin
  update chore_instances
    set status = 'approved', claimed_by = kid, decided_by = auth.uid(), decided_at = app_now()
    where id = instance returning * into inst;
  insert into star_ledger(family_id, kid_id, delta, reason, instance_id, created_by)
    values (inst.family_id, kid, inst.stars, 'chore', instance, auth.uid());
end $$;

create or replace function public.decide_submission(submission uuid, approve boolean, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  s submissions%rowtype;
  inst chore_instances%rowtype;
begin
  select * into s from submissions where id = submission and family_id = fid for update;
  if not found then raise exception 'not_found'; end if;
  if s.status <> 'pending' then raise exception 'not_pending'; end if;
  select * into inst from chore_instances where id = s.instance_id for update;

  update submissions
    set status = case when approve then 'approved' else 'rejected' end,
        note = decide_submission.note, decided_by = auth.uid(), decided_at = app_now()
    where id = submission;

  if approve then
    perform approve_instance_internal(inst.id, s.kid_id);
  else
    update chore_instances
      set status = case when inst.day < family_today(fid) then 'missed' else 'open' end,
          claimed_by = null, decided_by = auth.uid(), decided_at = app_now()
      where id = inst.id;
  end if;
end $$;

revoke execute on function public.submit_chore(uuid, text), public.approve_instance_internal(uuid, uuid),
  public.decide_submission(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.submit_chore(uuid, text), public.decide_submission(uuid, boolean, text) to authenticated;
