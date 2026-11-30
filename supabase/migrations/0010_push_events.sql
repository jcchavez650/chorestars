-- Which notification (if any) a row change should send. Wired to triggers in 0090_schedules.sql.
create or replace function public.push_event(tbl text, op text, old_status text, new_status text) returns text
language sql immutable as $$
  select case
    when op = 'INSERT' and new_status = 'pending' then
      case tbl when 'submissions' then 'submission_pending' when 'redemptions' then 'redemption_pending' end
    when op = 'UPDATE' and old_status = 'pending' and new_status <> 'pending' then
      case tbl when 'submissions' then 'submission_decided' when 'redemptions' then 'redemption_decided' end
  end
$$;
revoke execute on function public.push_event(text, text, text, text) from public, anon, authenticated;
