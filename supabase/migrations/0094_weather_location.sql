-- Where the family is, for the kitchen screen's weather. Set by parents in Family settings
-- (the families_update policy already limits updates to parents).
alter table public.families
  add column weather_place text,
  add column weather_lat double precision,
  add column weather_lon double precision;

grant update (weather_place, weather_lat, weather_lon) on public.families to authenticated;
