-- Supabase-only wiring: scheduled jobs, push triggers, realtime. (Skipped by the local test harness.)
-- Needs two Vault secrets, created once in the Supabase SQL editor (see README):
--   select vault.create_secret('https://<project>.supabase.co', 'project_url');
--   select vault.create_secret('<service role key>', 'service_role_key');

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Call one of our Edge Functions with the service role key.
create or replace function public.call_edge_function(fn text, payload jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
  key text := (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key');
begin
  if base is null or key is null then return; end if;
  perform net.http_post(
    url := base || '/functions/v1/' || fn,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key),
    body := payload
  );
end $$;
revoke execute on function public.call_edge_function(text, jsonb) from public, anon, authenticated;

-- Hourly, so every family's local midnight is handled within the hour.
select cron.unschedule(jobid) from cron.job where jobname in ('chorestars-daily-jobs', 'chorestars-purge-photos');
select cron.schedule('chorestars-daily-jobs', '5 * * * *', $$select public.run_daily_jobs()$$);
select cron.schedule('chorestars-purge-photos', '17 3 * * *', $$select public.call_edge_function('purge-photos', '{}'::jsonb)$$);

-- Push notifications. Never let a notification problem block the chore itself.
create or replace function public.notify_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text := push_event(tg_table_name, tg_op, case when tg_op = 'UPDATE' then old.status end, new.status);
begin
  if ev is not null then
    begin
      perform call_edge_function('send-push', jsonb_build_object('event', ev, 'row_id', new.id));
    exception when others then
      raise warning 'push notify failed: %', sqlerrm;
    end;
  end if;
  return new;
end $$;
revoke execute on function public.notify_push() from public, anon, authenticated;

drop trigger if exists submissions_push on public.submissions;
create trigger submissions_push after insert or update of status on public.submissions
  for each row execute function public.notify_push();
drop trigger if exists redemptions_push on public.redemptions;
create trigger redemptions_push after insert or update of status on public.redemptions
  for each row execute function public.notify_push();

-- Live updates in the app (RLS still applies to what each person receives).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.chore_instances, public.submissions, public.redemptions;
  end if;
exception when duplicate_object then null;
end $$;
