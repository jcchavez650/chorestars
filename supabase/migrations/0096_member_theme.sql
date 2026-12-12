-- Per-person color theme (each kid, parent and the kitchen screen can have their own).

alter table public.members add column theme text not null default 'niners'
  check (theme in ('classic', 'niners', 'chivas', 'ironman', 'spiderman', 'thor'));
grant select (theme) on public.members to authenticated;

create or replace function public.set_my_theme(t text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if t not in ('classic', 'niners', 'chivas', 'ironman', 'spiderman', 'thor') then raise exception 'invalid_theme'; end if;
  update members set theme = t where user_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;

-- Nobody taps the kitchen screen, so a parent picks its theme.
create or replace function public.set_kitchen_theme(kitchen uuid, t text) returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid := require_parent();
begin
  if t not in ('classic', 'niners', 'chivas', 'ironman', 'spiderman', 'thor') then raise exception 'invalid_theme'; end if;
  update members set theme = t where user_id = kitchen and family_id = fid and role = 'kitchen';
  if not found then raise exception 'not_found'; end if;
end $$;

revoke execute on function public.set_my_theme(text), public.set_kitchen_theme(uuid, text) from public, anon, authenticated;
grant execute on function public.set_my_theme(text), public.set_kitchen_theme(uuid, text) to authenticated;

-- Parents see the kitchen screen's theme in its setup card.
drop function public.kitchen_status();
create function public.kitchen_status() returns table (user_id uuid, created_at timestamptz, theme text)
language plpgsql stable security definer set search_path = public as $$
declare fid uuid := require_parent();
begin
  return query select m.user_id, m.created_at, m.theme from members m where m.family_id = fid and m.role = 'kitchen';
end $$;
revoke execute on function public.kitchen_status() from public, anon, authenticated;
grant execute on function public.kitchen_status() to authenticated;
