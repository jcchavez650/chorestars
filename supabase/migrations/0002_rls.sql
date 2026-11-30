-- Row-level security. Every table is family-scoped; kids see only their own things.
-- Balance-changing tables have no client write privileges at all: writes go through RPC functions.

create or replace function public.my_family() returns uuid
language sql stable security definer set search_path = public as $$
  select family_id from members where user_id = auth.uid()
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from members where user_id = auth.uid()
$$;

create or replace function public.is_parent() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'parent' from members where user_id = auth.uid()), false)
$$;

-- Is the caller assigned to this chore?
create or replace function public.is_assigned(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from chore_assignees where chore_id = cid and kid_id = auth.uid())
$$;

-- Start from nothing, then grant only what clients need.
revoke all on all tables in schema public from anon, authenticated;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- families
grant select, update (name, timezone, cents_per_star) on public.families to authenticated;
create policy families_select on public.families for select to authenticated using (id = my_family());
create policy families_update on public.families for update to authenticated using (id = my_family() and is_parent()) with check (id = my_family());

-- members
grant select, update (display_name, avatar) on public.members to authenticated;
create policy members_select on public.members for select to authenticated using (family_id = my_family());
create policy members_update on public.members for update to authenticated using (family_id = my_family() and is_parent()) with check (family_id = my_family());

-- chores (no delete: deactivate_chore keeps history)
grant select, insert, update on public.chores to authenticated;
create policy chores_select on public.chores for select to authenticated using (family_id = my_family());
create policy chores_insert on public.chores for insert to authenticated with check (family_id = my_family() and is_parent());
create policy chores_update on public.chores for update to authenticated using (family_id = my_family() and is_parent()) with check (family_id = my_family());

-- chore_assignees
grant select, insert, delete on public.chore_assignees to authenticated;
create policy assignees_select on public.chore_assignees for select to authenticated
  using (exists (select 1 from chores c where c.id = chore_id and c.family_id = my_family()));
create policy assignees_insert on public.chore_assignees for insert to authenticated
  with check (is_parent()
    and exists (select 1 from chores c where c.id = chore_id and c.family_id = my_family())
    and exists (select 1 from members m where m.user_id = kid_id and m.family_id = my_family() and m.role = 'kid'));
create policy assignees_delete on public.chore_assignees for delete to authenticated
  using (is_parent() and exists (select 1 from chores c where c.id = chore_id and c.family_id = my_family()));

-- chore_instances (read only)
grant select on public.chore_instances to authenticated;
create policy instances_select on public.chore_instances for select to authenticated
  using (family_id = my_family() and (is_parent() or claimed_by = auth.uid() or is_assigned(chore_id)));

-- submissions (read only)
grant select on public.submissions to authenticated;
create policy submissions_select on public.submissions for select to authenticated
  using (family_id = my_family() and (is_parent() or kid_id = auth.uid()));

-- rewards
grant select, insert, update on public.rewards to authenticated;
create policy rewards_select on public.rewards for select to authenticated using (family_id = my_family());
create policy rewards_insert on public.rewards for insert to authenticated with check (family_id = my_family() and is_parent());
create policy rewards_update on public.rewards for update to authenticated using (family_id = my_family() and is_parent()) with check (family_id = my_family());

-- redemptions, star_ledger, payouts (read only)
grant select on public.redemptions, public.star_ledger, public.payouts to authenticated;
create policy redemptions_select on public.redemptions for select to authenticated
  using (family_id = my_family() and (is_parent() or kid_id = auth.uid()));
create policy ledger_select on public.star_ledger for select to authenticated
  using (family_id = my_family() and (is_parent() or kid_id = auth.uid()));
create policy payouts_select on public.payouts for select to authenticated
  using (family_id = my_family() and (is_parent() or kid_id = auth.uid()));

-- activity_log, invites: parents read
grant select on public.activity_log, public.invites to authenticated;
create policy activity_select on public.activity_log for select to authenticated using (family_id = my_family() and is_parent());
create policy invites_select on public.invites for select to authenticated using (family_id = my_family() and is_parent());

-- family_creation_codes: RLS on, no policies, no grants.

-- Views (run with the caller's rights, so RLS applies underneath)
create view public.kid_balances with (security_invoker = true) as
  select m.user_id as kid_id, m.family_id, coalesce(sum(l.delta), 0)::int as stars
  from members m
  left join star_ledger l on l.kid_id = m.user_id
  where m.role = 'kid' and (is_parent() or m.user_id = auth.uid())
  group by m.user_id, m.family_id;

create view public.money_owed with (security_invoker = true) as
  select m.user_id as kid_id, m.family_id,
    (coalesce((select sum(r.cents) from redemptions r where r.kid_id = m.user_id and r.kind = 'cash' and r.status = 'approved'), 0)
     - coalesce((select sum(p.cents) from payouts p where p.kid_id = m.user_id), 0))::int as cents
  from members m
  where m.role = 'kid' and (is_parent() or m.user_id = auth.uid());

grant select on public.kid_balances, public.money_owed to authenticated;

-- Functions are opt-in: nothing is callable by clients unless a later migration grants it.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.app_now(), public.my_family(), public.my_role(), public.is_parent(), public.is_assigned(uuid), public.family_today(uuid) to authenticated, service_role;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
