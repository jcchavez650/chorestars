-- ChoreStars schema. Balances are never stored: they are sums of star_ledger.

create extension if not exists pgcrypto;

-- Clock that tests can pin with: set app.now = '2026-12-01T08:00:00Z'
create or replace function public.app_now() returns timestamptz
language sql stable as $$
  select coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now())
$$;

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  timezone text not null default 'America/Los_Angeles',
  cents_per_star int not null default 10 check (cents_per_star > 0),
  created_at timestamptz not null default now()
);

create or replace function public.family_today(fid uuid) returns date
language sql stable security definer set search_path = public as $$
  select (app_now() at time zone f.timezone)::date from families f where f.id = fid
$$;

create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  role text not null check (role in ('parent', 'kid')),
  display_name text not null,
  avatar text,
  username text unique,
  created_at timestamptz not null default now()
);
create index on public.members(family_id);

create table public.chores (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  emoji text not null default '⭐',
  stars int not null check (stars > 0),
  time_of_day time,
  repeat text not null check (repeat in ('daily', 'weekly', 'once')),
  weekdays int[],
  due_date date,
  starts_on date not null,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (repeat <> 'weekly' or (weekdays is not null and cardinality(weekdays) > 0 and weekdays <@ array[0,1,2,3,4,5,6])),
  check (repeat <> 'once' or (due_date is not null and due_date >= starts_on))
);
create index on public.chores(family_id);

create table public.chore_assignees (
  chore_id uuid not null references public.chores(id) on delete cascade,
  kid_id uuid not null references public.members(user_id) on delete cascade,
  primary key (chore_id, kid_id)
);
create index on public.chore_assignees(kid_id);

create table public.chore_instances (
  id uuid primary key default gen_random_uuid(),
  chore_id uuid not null references public.chores(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  day date not null,
  window_start date not null,
  status text not null default 'open' check (status in ('open', 'pending', 'approved', 'missed', 'excused')),
  claimed_by uuid references public.members(user_id) on delete set null,
  decided_by uuid,
  decided_at timestamptz,
  stars int not null,
  title text not null,
  emoji text not null,
  recurring boolean not null,
  created_at timestamptz not null default now(),
  unique (chore_id, day)
);
create index on public.chore_instances(family_id, day);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  instance_id uuid not null references public.chore_instances(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  kid_id uuid not null references public.members(user_id) on delete cascade,
  photo_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  decided_by uuid,
  decided_at timestamptz,
  photo_deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.submissions(family_id, status);

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  emoji text not null default '🎁',
  stars int not null check (stars > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.redemptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  kid_id uuid not null references public.members(user_id) on delete cascade,
  kind text not null check (kind in ('reward', 'cash')),
  reward_id uuid references public.rewards(id) on delete set null,
  title text not null,
  stars int not null check (stars > 0),
  cents int,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.redemptions(family_id, status);

create table public.star_ledger (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  kid_id uuid not null references public.members(user_id) on delete cascade,
  delta int not null check (delta <> 0),
  reason text not null check (reason in ('chore', 'chore_undo', 'redemption', 'adjustment')),
  instance_id uuid references public.chore_instances(id) on delete set null,
  redemption_id uuid references public.redemptions(id) on delete set null,
  note text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index on public.star_ledger(kid_id);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  kid_id uuid not null references public.members(user_id) on delete cascade,
  cents int not null check (cents > 0),
  created_by uuid,
  created_at timestamptz not null default now()
);

create table public.activity_log (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  actor uuid,
  action text not null,
  instance_id uuid references public.chore_instances(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create table public.invites (
  code text primary key,
  family_id uuid not null references public.families(id) on delete cascade,
  created_by uuid,
  expires_at timestamptz not null,
  used_by uuid,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- Owner-controlled: rows are added by hand in the Supabase dashboard.
create table public.family_creation_codes (
  code text primary key,
  used_by uuid,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
