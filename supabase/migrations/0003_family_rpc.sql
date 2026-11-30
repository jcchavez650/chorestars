-- Families, invites, kid membership. Errors are raised as short codes the UI translates.

create or replace function public.require_parent() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare fid uuid;
begin
  select family_id into fid from members where user_id = auth.uid() and role = 'parent';
  if fid is null then raise exception 'parents_only'; end if;
  return fid;
end $$;

create or replace function public.random_code(len int) returns text
language sql volatile as $$
  -- No 0/O/1/I so codes are easy to read aloud.
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, len)
$$;

create or replace function public.create_family(code text, family_name text, display_name text, tz text)
returns uuid language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'already_in_family'; end if;
  update family_creation_codes c set used_by = auth.uid(), used_at = app_now()
    where c.code = upper(trim(create_family.code)) and c.used_by is null;
  if not found then raise exception 'invalid_code'; end if;
  if tz is null or not exists (select 1 from pg_timezone_names where name = tz) then tz := 'America/Los_Angeles'; end if;
  insert into families(name, timezone) values (coalesce(nullif(trim(family_name), ''), 'Our family'), tz) returning id into fid;
  insert into members(user_id, family_id, role, display_name)
    values (auth.uid(), fid, 'parent', coalesce(nullif(trim(display_name), ''), 'Parent'));
  return fid;
end $$;

create or replace function public.create_invite() returns text
language plpgsql security definer set search_path = public as $$
declare fid uuid := require_parent(); c text;
begin
  loop
    c := random_code(8);
    exit when not exists (select 1 from invites where invites.code = c);
  end loop;
  insert into invites(code, family_id, created_by, expires_at) values (c, fid, auth.uid(), app_now() + interval '7 days');
  return c;
end $$;

create or replace function public.accept_invite(code text, display_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'already_in_family'; end if;
  update invites i set used_by = auth.uid(), used_at = app_now()
    where i.code = upper(trim(accept_invite.code)) and i.used_by is null and i.expires_at > app_now()
    returning i.family_id into fid;
  if fid is null then raise exception 'invalid_invite'; end if;
  insert into members(user_id, family_id, role, display_name)
    values (auth.uid(), fid, 'parent', coalesce(nullif(trim(display_name), ''), 'Parent'));
  return fid;
end $$;

-- Called only by the create-kid Edge Function (service role).
create or replace function public.add_kid_member(kid_user uuid, family uuid, display_name text, username text)
returns void language sql security definer set search_path = public as $$
  insert into members(user_id, family_id, role, display_name, username) values (kid_user, family, 'kid', display_name, username)
$$;

revoke execute on function public.require_parent(), public.random_code(int), public.create_family(text, text, text, text),
  public.create_invite(), public.accept_invite(text, text), public.add_kid_member(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_family(text, text, text, text), public.create_invite(), public.accept_invite(text, text) to authenticated;
grant execute on function public.add_kid_member(uuid, uuid, text, text) to service_role;
grant execute on function public.require_parent() to authenticated, service_role;
