-- Per-person language (English / Spanish), used by the app and by push notifications.

alter table public.members add column language text not null default 'en' check (language in ('en', 'es'));
grant select (language) on public.members to authenticated;

create or replace function public.set_my_language(lang text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if lang not in ('en', 'es') then raise exception 'invalid_language'; end if;
  update members set language = lang where user_id = auth.uid();
  if not found then raise exception 'not_found'; end if;
end $$;
revoke execute on function public.set_my_language(text) from public, anon, authenticated;
grant execute on function public.set_my_language(text) to authenticated;

-- Same events as 0009, now worded in each recipient's language.
create or replace function public.notification_targets(event text, row_id uuid)
returns table (user_id uuid, title text, body text, url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if event in ('submission_pending', 'submission_decided') then
    return query
      with s as (
        select sb.*, ci.title as chore, ci.stars, m.display_name as kid_name, m.language as kid_lang
        from submissions sb join chore_instances ci on ci.id = sb.instance_id join members m on m.user_id = sb.kid_id
        where sb.id = row_id
      )
      select p.user_id,
             s.kid_name || case when p.language = 'es' then ' envió una foto' else ' sent a photo' end,
             s.chore, '#/parent'
        from s join members p on p.family_id = s.family_id and p.role = 'parent'
        where event = 'submission_pending' and s.status = 'pending'
      union all
      select s.kid_id,
             case
               when s.status = 'approved' and s.kid_lang = 'es' then '¡Aprobada! +' || s.stars || ' ⭐'
               when s.status = 'approved' then 'Approved! +' || s.stars || ' ⭐'
               when s.kid_lang = 'es' then 'Devuelta: ' || s.chore
               else 'Sent back: ' || s.chore
             end,
             case when s.status = 'approved' then s.chore else coalesce(s.note, '') end,
             '#/kid'
        from s where event = 'submission_decided' and s.status in ('approved', 'rejected');
  elsif event in ('redemption_pending', 'redemption_decided') then
    return query
      with r as (
        select rd.*, m.display_name as kid_name, m.language as kid_lang
        from redemptions rd join members m on m.user_id = rd.kid_id
        where rd.id = row_id
      )
      select p.user_id,
             r.kid_name || case when p.language = 'es' then ' quiere: ' else ' wants: ' end
               || case when r.kind = 'cash' then (case when p.language = 'es' then 'Cobrar ' else 'Cash out ' end) || money_text(r.cents) else r.title end,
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
               || case when r.kind = 'cash' then (case when r.kid_lang = 'es' then 'Cobrar ' else 'Cash out ' end) || money_text(r.cents) else r.title end,
             '', '#/kid/rewards'
        from r where event = 'redemption_decided' and r.status in ('approved', 'declined');
  end if;
end $$;
revoke execute on function public.notification_targets(text, uuid) from public, anon, authenticated;
grant execute on function public.notification_targets(text, uuid) to service_role;
