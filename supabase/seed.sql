-- Local development only: a family code so you can create a family.
insert into public.family_creation_codes(code) values ('LOCALDEV') on conflict do nothing;
