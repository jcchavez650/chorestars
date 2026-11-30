-- Fixes from the final review.

-- 1. Changing when a chore happens must not leave stale open instances behind
--    (a moved one-time chore could otherwise be done, and paid, twice).
create or replace function public.chore_schedule_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare today date := family_today(new.family_id);
begin
  if (new.repeat, new.weekdays, new.due_date, new.starts_on)
     is not distinct from (old.repeat, old.weekdays, old.due_date, old.starts_on) then
    return new;
  end if;
  if old.repeat = 'once' and exists (
    select 1 from chore_instances where chore_id = old.id and status in ('pending', 'approved', 'excused')
  ) then
    raise exception 'already_done';
  end if;
  delete from chore_instances
    where chore_id = old.id and status = 'open' and (old.repeat = 'once' or day >= today);
  perform ensure_instances_internal(new.family_id, today);
  return new;
end $$;
revoke execute on function public.chore_schedule_changed() from public, anon, authenticated;

create trigger chores_schedule_changed after update on public.chores
  for each row execute function public.chore_schedule_changed();

-- 2. Kids see only their own chores and assignments; usernames are for parents.
drop policy chores_select on public.chores;
create policy chores_select on public.chores for select to authenticated
  using (family_id = my_family() and (is_parent() or is_assigned(id)));

drop policy assignees_select on public.chore_assignees;
create policy assignees_select on public.chore_assignees for select to authenticated
  using (exists (select 1 from chores c where c.id = chore_id and c.family_id = my_family())
         and (is_parent() or is_assigned(chore_id)));

revoke select on public.members from authenticated;
grant select (user_id, family_id, role, display_name, avatar, created_at) on public.members to authenticated;

create or replace function public.list_members()
returns table (user_id uuid, role text, display_name text, avatar text, username text)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.role, m.display_name, m.avatar, case when is_parent() then m.username end
  from members m where m.family_id = my_family()
  order by m.display_name
$$;
revoke execute on function public.list_members() from public, anon, authenticated;
grant execute on function public.list_members() to authenticated;

-- 3. Uploads no submission points at (lost a race, send failed after upload) get cleaned up too.
create or replace function public.orphan_photos() returns table (name text)
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'proofs'
    and o.created_at < app_now() - interval '1 day'
    and not exists (select 1 from public.submissions s where s.photo_path = o.name)
  order by o.created_at
  limit 1000
$$;
revoke execute on function public.orphan_photos() from public, anon, authenticated;
grant execute on function public.orphan_photos() to service_role;
