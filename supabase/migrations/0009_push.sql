-- Web push: where to send, and what to say for each event.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.money_text(cents int) returns text
language sql immutable as $$ select to_char(cents / 100.0, 'FM$999999990.00') $$;

-- event: submission_pending | submission_decided | redemption_pending | redemption_decided
create or replace function public.notification_targets(event text, row_id uuid)
returns table (user_id uuid, title text, body text, url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if event in ('submission_pending', 'submission_decided') then
    return query
      with s as (
        select sb.*, ci.title as chore, ci.stars, m.display_name as kid_name
        from submissions sb join chore_instances ci on ci.id = sb.instance_id join members m on m.user_id = sb.kid_id
        where sb.id = row_id
      )
      select p.user_id, s.kid_name || ' sent a photo', s.chore, '#/parent'
        from s join members p on p.family_id = s.family_id and p.role = 'parent'
        where event = 'submission_pending' and s.status = 'pending'
      union all
      select s.kid_id,
             case when s.status = 'approved' then 'Approved! +' || s.stars || ' ⭐' else 'Sent back: ' || s.chore end,
             case when s.status = 'approved' then s.chore else coalesce(s.note, '') end,
             '#/kid'
        from s where event = 'submission_decided' and s.status in ('approved', 'rejected');
  elsif event in ('redemption_pending', 'redemption_decided') then
    return query
      with r as (
        select rd.*, m.display_name as kid_name,
               case when rd.kind = 'cash' then 'Cash out ' || money_text(rd.cents) else rd.title end as what
        from redemptions rd join members m on m.user_id = rd.kid_id
        where rd.id = row_id
      )
      select p.user_id, r.kid_name || ' wants: ' || r.what, r.stars || ' ⭐', '#/parent'
        from r join members p on p.family_id = r.family_id and p.role = 'parent'
        where event = 'redemption_pending' and r.status = 'pending'
      union all
      select r.kid_id, case when r.status = 'approved' then 'Yes! ' || r.what else 'Not this time: ' || r.what end, '', '#/kid/rewards'
        from r where event = 'redemption_decided' and r.status in ('approved', 'declined');
  end if;
end $$;

revoke execute on function public.money_text(int), public.notification_targets(text, uuid) from public, anon, authenticated;
grant execute on function public.notification_targets(text, uuid) to service_role;
