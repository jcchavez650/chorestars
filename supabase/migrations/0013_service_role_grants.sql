-- Edge Functions use the service role (server-side only, never shipped to browsers).
-- Hosted Supabase no longer grants it data access on new tables by default, so grant it explicitly.
grant select, insert, update, delete on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
