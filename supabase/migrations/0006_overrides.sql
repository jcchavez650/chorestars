-- Parent overrides. Each one is logged in activity_log.

create or replace function public.lock_family_instance(instance uuid, fid uuid) returns public.chore_instances
language plpgsql security definer set search_path = public as $$
declare inst chore_instances%rowtype;
begin
  select * into inst from chore_instances where id = instance and family_id = fid for update;
  if not found then raise exception 'not_found'; end if;
  return inst;
end $$;

create or replace function public.override_mark_done(instance uuid, kid uuid default null, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  inst chore_instances%rowtype := lock_family_instance(instance, fid);
  n_assignees int;
  credit uuid := kid;
begin
  if inst.status not in ('open', 'missed', 'pending') then raise exception 'invalid_status'; end if;
  select count(*) into n_assignees from chore_assignees where chore_id = inst.chore_id;
  if credit is null and inst.status = 'pending' then credit := inst.claimed_by; end if;
  if credit is null then
    if n_assignees <> 1 then raise exception 'kid_required'; end if;
    select kid_id into credit from chore_assignees where chore_id = inst.chore_id;
  end if;
  if not exists (select 1 from chore_assignees where chore_id = inst.chore_id and kid_id = credit) then
    raise exception 'not_assigned';
  end if;

  -- A pending photo from the credited kid counts as approved; any other pending one is set aside.
  update submissions
    set status = case when kid_id = credit then 'approved' else 'rejected' end,
        decided_by = auth.uid(), decided_at = app_now()
    where instance_id = instance and status = 'pending';

  perform approve_instance_internal(instance, credit);
  insert into activity_log(family_id, actor, action, instance_id, note) values (fid, auth.uid(), 'mark_done', instance, note);
end $$;

create or replace function public.override_excuse(instance uuid, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  inst chore_instances%rowtype := lock_family_instance(instance, fid);
begin
  if inst.status not in ('open', 'missed') then raise exception 'invalid_status'; end if;
  update chore_instances set status = 'excused', claimed_by = null, decided_by = auth.uid(), decided_at = app_now()
    where id = instance;
  insert into activity_log(family_id, actor, action, instance_id, note) values (fid, auth.uid(), 'excuse', instance, note);
end $$;

create or replace function public.override_undo(instance uuid, note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  inst chore_instances%rowtype := lock_family_instance(instance, fid);
begin
  if inst.status <> 'approved' then raise exception 'invalid_status'; end if;
  insert into star_ledger(family_id, kid_id, delta, reason, instance_id, note, created_by)
    values (fid, inst.claimed_by, -inst.stars, 'chore_undo', instance, note, auth.uid());
  update chore_instances
    set status = case when inst.day < family_today(fid) then 'missed' else 'open' end,
        claimed_by = null, decided_by = auth.uid(), decided_at = app_now()
    where id = instance;
  insert into activity_log(family_id, actor, action, instance_id, note) values (fid, auth.uid(), 'undo', instance, note);
end $$;

revoke execute on function public.lock_family_instance(uuid, uuid), public.override_mark_done(uuid, uuid, text),
  public.override_excuse(uuid, text), public.override_undo(uuid, text) from public, anon, authenticated;
grant execute on function public.override_mark_done(uuid, uuid, text), public.override_excuse(uuid, text),
  public.override_undo(uuid, text) to authenticated;
