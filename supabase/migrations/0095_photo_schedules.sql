-- Supabase-only wiring for family photos (skipped by the local test harness; see 0090).
-- Push notification when a kid shares a photo or a parent decides, using notify_push() from 0090.
drop trigger if exists family_photos_push on public.family_photos;
create trigger family_photos_push after insert or update of status on public.family_photos
  for each row execute function public.notify_push();

-- Live updates for the kitchen screen and parent approval queue (RLS still applies).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.family_photos;
  end if;
exception when duplicate_object then null;
end $$;
