-- Optional Spanish names for chores and rewards, shown to people whose language is Spanish.

alter table public.chores add column title_es text;
alter table public.rewards add column title_es text;
alter table public.chore_instances add column title_es text;
alter table public.redemptions add column title_es text;

-- Instances keep a copy of the Spanish name too (same snapshot rule as the English title).
create or replace function public.ensure_instances_internal(fid uuid, d date) returns void
language sql security definer set search_path = public as $$
  insert into chore_instances(chore_id, family_id, day, window_start, stars, title, title_es, emoji, recurring)
  select c.id, c.family_id, d, d, c.stars, c.title, c.title_es, c.emoji, true
  from chores c
  where c.family_id = fid and c.active and c.repeat <> 'once' and chore_occurs_on(c, d)
  on conflict (chore_id, day) do nothing;

  insert into chore_instances(chore_id, family_id, day, window_start, stars, title, title_es, emoji, recurring)
  select c.id, c.family_id, c.due_date, c.starts_on, c.stars, c.title, c.title_es, c.emoji, false
  from chores c
  where c.family_id = fid and c.active and c.repeat = 'once' and c.starts_on <= d
  on conflict (chore_id, day) do nothing;
$$;

-- Today's existing instances pick up Spanish names added later, until they're decided.
create or replace function public.chore_names_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.title_es is distinct from old.title_es then
    update chore_instances set title_es = new.title_es
      where chore_id = new.id and status in ('open', 'pending') and day >= family_today(new.family_id);
  end if;
  return new;
end $$;
revoke execute on function public.chore_names_changed() from public, anon, authenticated;
create trigger chores_names_changed after update of title_es on public.chores
  for each row execute function public.chore_names_changed();

create or replace function public.request_redemption(kind text, reward uuid default null, stars int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  fid uuid;
  r rewards%rowtype;
  cost int;
  ttl text;
  ttl_es text;
  cents int;
  rid uuid;
begin
  -- Locking the kid's member row serializes two quick requests from the same kid.
  select family_id into fid from members where user_id = me and role = 'kid' for update;
  if fid is null then raise exception 'kids_only'; end if;

  if kind = 'reward' then
    select * into r from rewards where id = reward and family_id = fid and active;
    if not found then raise exception 'not_found'; end if;
    cost := r.stars; ttl := r.title; ttl_es := r.title_es;
  elsif kind = 'cash' then
    if stars is null or stars <= 0 then raise exception 'invalid_amount'; end if;
    cost := stars; ttl := 'Cash out';
    select stars * f.cents_per_star into cents from families f where f.id = fid;
  else
    raise exception 'invalid_kind';
  end if;

  if cost > available_stars_internal(me) then raise exception 'not_enough_stars'; end if;

  insert into redemptions(family_id, kid_id, kind, reward_id, title, title_es, stars, cents)
    values (fid, me, kind, case when kind = 'reward' then reward end, ttl, ttl_es, cost, cents)
    returning id into rid;
  return rid;
end $$;
revoke execute on function public.request_redemption(text, uuid, int) from public, anon, authenticated;
grant execute on function public.request_redemption(text, uuid, int) to authenticated;

-- Notifications use the Spanish chore/reward name for Spanish speakers when one is set.
create or replace function public.notification_targets(event text, row_id uuid)
returns table (user_id uuid, title text, body text, url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if event in ('submission_pending', 'submission_decided') then
    return query
      with s as (
        select sb.*, ci.title as chore, coalesce(ci.title_es, ci.title) as chore_es, ci.stars, m.display_name as kid_name, m.language as kid_lang
        from submissions sb join chore_instances ci on ci.id = sb.instance_id join members m on m.user_id = sb.kid_id
        where sb.id = row_id
      )
      select p.user_id,
             s.kid_name || case when p.language = 'es' then ' envió una foto' else ' sent a photo' end,
             case when p.language = 'es' then s.chore_es else s.chore end, '#/parent'
        from s join members p on p.family_id = s.family_id and p.role = 'parent'
        where event = 'submission_pending' and s.status = 'pending'
      union all
      select s.kid_id,
             case
               when s.status = 'approved' and s.kid_lang = 'es' then '¡Aprobada! +' || s.stars || ' ⭐'
               when s.status = 'approved' then 'Approved! +' || s.stars || ' ⭐'
               when s.kid_lang = 'es' then 'Devuelta: ' || s.chore_es
               else 'Sent back: ' || s.chore
             end,
             case when s.status <> 'approved' then coalesce(s.note, '') when s.kid_lang = 'es' then s.chore_es else s.chore end,
             '#/kid'
        from s where event = 'submission_decided' and s.status in ('approved', 'rejected');
  elsif event in ('redemption_pending', 'redemption_decided') then
    return query
      with r as (
        select rd.*, coalesce(rd.title_es, rd.title) as what_es, m.display_name as kid_name, m.language as kid_lang
        from redemptions rd join members m on m.user_id = rd.kid_id
        where rd.id = row_id
      )
      select p.user_id,
             r.kid_name || case when p.language = 'es' then ' quiere: ' else ' wants: ' end
               || case when r.kind = 'cash' then (case when p.language = 'es' then 'Cobrar ' else 'Cash out ' end) || money_text(r.cents) when p.language = 'es' then r.what_es else r.title end,
             r.stars || ' ⭐', '#/parent'
        from r join members p on p.family_id = r.family_id and p.role = 'parent'
        where event = 'redemption_pending' and r.status = 'pending'
      union all
      select r.kid_id,
             case
               when r.status = 'approved' and r.kid_lang = 'es' then '¡Sí! '
               when r.status = 'approved' then 'Yes! '
               when r.kid_lang = 'es' then 'Esta vez no: '
               else 'Not this time: '
             end
               || case when r.kind = 'cash' then (case when r.kid_lang = 'es' then 'Cobrar ' else 'Cash out ' end) || money_text(r.cents) when r.kid_lang = 'es' then r.what_es else r.title end,
             '', '#/kid/rewards'
        from r where event = 'redemption_decided' and r.status in ('approved', 'declined');
  end if;
end $$;
revoke execute on function public.notification_targets(text, uuid) from public, anon, authenticated;
grant execute on function public.notification_targets(text, uuid) to service_role;
