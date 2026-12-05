-- Test helper: "upload" a proof photo as the current user (goes through the storage policy) and return its path.
create or replace function public.test_photo() returns text language plpgsql as $$
declare p text := public.my_family()::text || '/' || auth.uid()::text || '/' || gen_random_uuid()::text || '.jpg';
begin
  insert into storage.objects(bucket_id, name, owner) values ('proofs', p, auth.uid());
  return p;
end $$;
revoke execute on function public.test_photo() from public, anon;
grant execute on function public.test_photo() to authenticated;
