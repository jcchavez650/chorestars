-- Kitchen role: a view-only family display account. It reads chore instances and the
-- family roster, and nothing else. It has no write policies and no RPC grants beyond
-- set_my_language, so every write path (all gated by is_parent() / require_parent() /
-- the 'kid' role) already rejects it.

alter table public.members drop constraint members_role_check;
alter table public.members add constraint members_role_check check (role in ('parent', 'kid', 'kitchen'));

-- Every kid's instances for the kitchen's own family (parents/kids policy from 0002 is unchanged).
create policy instances_select_kitchen on public.chore_instances for select to authenticated
  using (my_role() = 'kitchen' and family_id = my_family());

-- The kitchen reads chores for time_of_day (listInstances joins chores(time_of_day, chore_assignees)).
create policy chores_select_kitchen on public.chores for select to authenticated
  using (my_role() = 'kitchen' and family_id = my_family());

-- The kitchen card groups instances per kid, which needs the assignment rows
-- (0011 limited chore_assignees to parents and the assigned kid).
create policy assignees_select_kitchen on public.chore_assignees for select to authenticated
  using (my_role() = 'kitchen'
    and exists (select 1 from members m where m.user_id = kid_id and m.family_id = my_family()));

-- The kitchen shows no notifications, so it may not register push subscriptions (0009 allowed any user).
drop policy push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid() and my_role() in ('parent', 'kid'))
  with check (user_id = auth.uid() and my_role() in ('parent', 'kid'));

-- Called only by the create-kitchen Edge Function (service role).
create or replace function public.add_kitchen_member(kitchen_user uuid, family uuid, lang text default 'en')
returns void language sql security definer set search_path = public as $$
  insert into members(user_id, family_id, role, display_name, language) values (kitchen_user, family, 'kitchen', 'Kitchen', lang)
$$;

-- Does this family have a kitchen account, and since when? Parents only.
create or replace function public.kitchen_status() returns table (user_id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare fid uuid := require_parent();
begin
  return query select m.user_id, m.created_at from members m where m.family_id = fid and m.role = 'kitchen';
end $$;

revoke execute on function public.add_kitchen_member(uuid, uuid, text), public.kitchen_status() from public, anon, authenticated;
grant execute on function public.add_kitchen_member(uuid, uuid, text) to service_role;
grant execute on function public.kitchen_status() to authenticated;
