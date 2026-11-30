-- Internal calls to our Edge Functions carry a dedicated shared secret (Vault 'cron_secret'),
-- because the functions' own service key may differ from the one stored in Vault.
create or replace function public.call_edge_function(fn text, payload jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  base text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
  key text := (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key');
  cron text := (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret');
begin
  if base is null or key is null or cron is null then return; end if;
  perform net.http_post(
    url := base || '/functions/v1/' || fn,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key, 'x-chorestars-secret', cron),
    body := payload
  );
end $$;
revoke execute on function public.call_edge_function(text, jsonb) from public, anon, authenticated;
