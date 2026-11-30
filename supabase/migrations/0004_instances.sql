-- Turning chore definitions into dated chore instances.

create or replace function public.chore_occurs_on(c public.chores, d date) returns boolean
language sql immutable as $$
  select case c.repeat
    when 'daily' then d >= c.starts_on
    when 'weekly' then d >= c.starts_on and extract(dow from d)::int = any (c.weekdays)
    else false
  end
$$;

create or replace function public.ensure_instances_internal(fid uuid, d date) returns void
language sql security definer set search_path = public as $$
  insert into chore_instances(chore_id, family_id, day, window_start, stars, title, emoji, recurring)
  select c.id, c.family_id, d, d, c.stars, c.title, c.emoji, true
  from chores c
  where c.family_id = fid and c.active and c.repeat <> 'once' and chore_occurs_on(c, d)
  on conflict (chore_id, day) do nothing;

  insert into chore_instances(chore_id, family_id, day, window_start, stars, title, emoji, recurring)
  select c.id, c.family_id, c.due_date, c.starts_on, c.stars, c.title, c.emoji, false
  from chores c
  where c.family_id = fid and c.active and c.repeat = 'once' and c.starts_on <= d
  on conflict (chore_id, day) do nothing;
$$;

-- Called by the app on load so today's chores exist even if the hourly job hasn't run yet.
create or replace function public.ensure_instances(fid uuid, d date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if fid is distinct from my_family() then raise exception 'not_your_family'; end if;
  perform ensure_instances_internal(fid, d);
end $$;

-- Hourly (pg_cron): create today's instances everywhere and close out past days.
create or replace function public.run_daily_jobs() returns void
language plpgsql security definer set search_path = public as $$
declare f record; today date;
begin
  for f in select id from families loop
    today := family_today(f.id);
    perform ensure_instances_internal(f.id, today - 1);
    perform ensure_instances_internal(f.id, today);
    update chore_instances set status = 'missed'
      where family_id = f.id and status = 'open' and day < today;
  end loop;
end $$;

-- "Delete" a chore: stop future occurrences, keep all history.
create or replace function public.deactivate_chore(chore uuid) returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid := require_parent();
begin
  update chores set active = false where id = chore and family_id = fid;
  if not found then raise exception 'not_found'; end if;
  delete from chore_instances
    where chore_id = chore and status = 'open' and day >= family_today(fid);
end $$;

revoke execute on function public.chore_occurs_on(public.chores, date), public.ensure_instances_internal(uuid, date),
  public.ensure_instances(uuid, date), public.run_daily_jobs(), public.deactivate_chore(uuid) from public, anon, authenticated;
grant execute on function public.ensure_instances(uuid, date), public.deactivate_chore(uuid) to authenticated;
grant execute on function public.run_daily_jobs() to service_role;
