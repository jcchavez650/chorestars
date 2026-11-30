-- Rewards, cash-outs, payouts, manual adjustments. All star changes go through star_ledger.

create or replace function public.require_family_kid(kid uuid, fid uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from members where user_id = kid and family_id = fid and role = 'kid') then
    raise exception 'not_found';
  end if;
end $$;

create or replace function public.available_stars_internal(kid uuid) returns int
language sql stable security definer set search_path = public as $$
  select (coalesce((select sum(delta) from star_ledger where kid_id = kid), 0)
        - coalesce((select sum(stars) from redemptions where kid_id = kid and status = 'pending'), 0))::int
$$;

-- Readable by the kid themself or a parent in their family.
create or replace function public.available_stars(kid uuid) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if kid <> auth.uid() and not (is_parent() and exists (select 1 from members where user_id = kid and family_id = my_family())) then
    raise exception 'not_found';
  end if;
  return available_stars_internal(kid);
end $$;

create or replace function public.request_redemption(kind text, reward uuid default null, stars int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  fid uuid;
  r rewards%rowtype;
  cost int;
  ttl text;
  cents int;
  rid uuid;
begin
  -- Locking the kid's member row serializes two quick requests from the same kid.
  select family_id into fid from members where user_id = me and role = 'kid' for update;
  if fid is null then raise exception 'kids_only'; end if;

  if kind = 'reward' then
    select * into r from rewards where id = reward and family_id = fid and active;
    if not found then raise exception 'not_found'; end if;
    cost := r.stars; ttl := r.title;
  elsif kind = 'cash' then
    if stars is null or stars <= 0 then raise exception 'invalid_amount'; end if;
    cost := stars; ttl := 'Cash out';
    select stars * f.cents_per_star into cents from families f where f.id = fid;
  else
    raise exception 'invalid_kind';
  end if;

  if cost > available_stars_internal(me) then raise exception 'not_enough_stars'; end if;

  insert into redemptions(family_id, kid_id, kind, reward_id, title, stars, cents)
    values (fid, me, kind, case when kind = 'reward' then reward end, ttl, cost, cents)
    returning id into rid;
  return rid;
end $$;

create or replace function public.decide_redemption(redemption uuid, approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  r redemptions%rowtype;
begin
  select * into r from redemptions where id = redemption and family_id = fid for update;
  if not found then raise exception 'not_found'; end if;
  if r.status <> 'pending' then raise exception 'not_pending'; end if;
  update redemptions set status = case when approve then 'approved' else 'declined' end,
    decided_by = auth.uid(), decided_at = app_now() where id = redemption;
  if approve then
    insert into star_ledger(family_id, kid_id, delta, reason, redemption_id, created_by)
      values (fid, r.kid_id, -r.stars, 'redemption', redemption, auth.uid());
  end if;
end $$;

create or replace function public.mark_paid(kid uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := require_parent();
  owed int;
begin
  perform require_family_kid(kid, fid);
  perform 1 from members where user_id = kid for update;
  select (coalesce((select sum(cents) from redemptions where kid_id = kid and kind = 'cash' and status = 'approved'), 0)
        - coalesce((select sum(cents) from payouts where kid_id = kid), 0))::int into owed;
  if owed <= 0 then raise exception 'nothing_owed'; end if;
  insert into payouts(family_id, kid_id, cents, created_by) values (fid, kid, owed, auth.uid());
  return owed;
end $$;

create or replace function public.adjust_stars(kid uuid, delta int, note text) returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid := require_parent();
begin
  perform require_family_kid(kid, fid);
  if coalesce(trim(note), '') = '' then raise exception 'note_required'; end if;
  if delta = 0 then raise exception 'invalid_amount'; end if;
  insert into star_ledger(family_id, kid_id, delta, reason, note, created_by)
    values (fid, kid, delta, 'adjustment', trim(note), auth.uid());
end $$;

revoke execute on function public.require_family_kid(uuid, uuid), public.available_stars_internal(uuid), public.available_stars(uuid),
  public.request_redemption(text, uuid, int), public.decide_redemption(uuid, boolean), public.mark_paid(uuid),
  public.adjust_stars(uuid, int, text) from public, anon, authenticated;
grant execute on function public.available_stars(uuid), public.request_redemption(text, uuid, int),
  public.decide_redemption(uuid, boolean), public.mark_paid(uuid), public.adjust_stars(uuid, int, text) to authenticated;
