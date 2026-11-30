-- Views were created after 0002's blanket revoke, so they picked up the default grants. Anonymous visitors get nothing.
revoke all on public.kid_balances, public.money_owed from anon;
