# Chore Tracker (ChoreStars) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a family chore-and-reward PWA where kids submit photo proof of chores from their own phones, parents approve, stars buy rewards or cash, and parents see a progress dashboard.

**Architecture:** A static React PWA (served from GitHub Pages at `/chore-tracker/`) talks directly to Supabase. All business rules that touch state (submitting, approving, overrides, redemptions, ledger) live in Postgres `SECURITY DEFINER` functions called over RPC; row-level security makes every table family- and role-scoped. Pure display logic (dashboard stats, dates) lives in small JS modules. Three Edge Functions cover what needs the service key: kid accounts, photo purge, push sending.

**Tech Stack:** React 19 + Vite 6 (matching `trip-planner/client`), `react-router-dom` 7, `@supabase/supabase-js` 2, `vite-plugin-pwa`, `recharts` (trend chart), Vitest + `@testing-library/react` + `jsdom`, `pg` (DB tests against local Postgres 16), Playwright (e2e), Supabase Edge Functions (Deno/TypeScript), `web-push` via npm specifier in Deno.

**Spec:** `docs/superpowers/specs/2026-11-30-chore-tracker-design.md`

## Global Constraints

- All code lives in `chore-tracker/`; Supabase project files in `chore-tracker/supabase/`.
- Vite `base` = `/chore-tracker/`; PWA manifest `scope` and `start_url` = `/chore-tracker/`.
- Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` reach the browser. The service key is used only inside Edge Functions.
- Row-level security is enabled on **every** table in `public`. Balance-changing writes happen only through RPC functions; clients get no direct `insert/update/delete` on `chore_instances`, `submissions`, `star_ledger`, `redemptions`, `payouts`, `activity_log`.
- Star balance = `sum(star_ledger.delta)`; no stored balance column anywhere.
- Money stored as integer cents. Rate stored as `families.cents_per_star` (default `10`, i.e. 10 stars = $1).
- "Today" is always the family's local date: `(app_now() at time zone families.timezone)::date`. Default timezone `America/Los_Angeles`.
- Photos: compressed client-side to max 1280px longest side, JPEG quality 0.7; private bucket `proofs`; path `{family_id}/{kid_id}/{submission_uuid}.jpg`; purged 30 days after the submission is decided.
- Kid logins: username + PIN (min 6 digits, Supabase password minimum); synthetic email `{username}@kids.chorestars.invalid`.
- Visual identity is our own (name "ChoreStars", own palette); no NeatKid name, art, or green branding.
- Kitoz Burger must remain at the Pages site root after the workflow change.

## Review Focus

1. **Two kids submit the same shared chore at nearly the same time** → exactly one claims it; the other gets "Already taken by {name}" and nothing is uploaded under their claim. (Test in Task 5.)
2. **Double-tapped or over-budget redemption** → a kid can't request more than balance minus pending requests, even with two quick requests. (Test in Task 7.)
3. **Late evening in the family's time zone** (11:30 pm Los Angeles = next day UTC) → "today" is still the local day; chores aren't marked missed early. (Test in Task 4.)
4. **A chore is edited or deleted after it has history** → past instances, stars, and stats are unchanged; deleting only deactivates. (Test in Task 4.)
5. **Photo upload fails (weak signal)** → the chore stays open, the kid sees "Upload failed, try again," and retry works; no pending submission exists without a photo. (Test in Task 11.)

---

## File Structure

```
chore-tracker/
  package.json  vite.config.js  index.html  .env.example  README.md
  playwright.config.js
  scripts/test-db.sh                 # start/stop a throwaway local Postgres for DB tests
  supabase/
    config.toml
    migrations/
      0001_schema.sql                # tables, enums-as-checks, app_now(), views
      0002_rls.sql                   # RLS policies + helper fns (my_family(), is_parent())
      0003_family_rpc.sql            # create_family, create_invite, accept_invite
      0004_instances.sql             # chore_occurs_on, ensure_instances, run_daily_jobs, deactivate_chore
      0005_submissions.sql           # submit_chore, decide_submission
      0006_overrides.sql             # override_mark_done, override_excuse, override_undo
      0007_rewards.sql               # request_redemption, decide_redemption, mark_paid, adjust_stars
      0008_storage.sql               # proofs bucket + storage policies
      0009_push.sql                  # push_subscriptions table, notify trigger
      0090_schedules.sql             # pg_cron/pg_net schedules (Supabase only; skipped by test harness)
    functions/
      create-kid/index.ts  reset-kid-pin/index.ts  purge-photos/index.ts  send-push/index.ts
  tests/db/
    shim.sql                         # minimal auth/storage schemas + roles for plain Postgres
    harness.js                       # applyMigrations(), withTx(), as(), seedFamily()
    *.test.js
  src/
    main.jsx  App.jsx  styles.css
    lib/  supabase.js  time.js  stats.js  image.js  push.js
    api/  index.js                   # every Supabase call the UI makes (single seam for mocking)
    auth/ AuthProvider.jsx  LoginParent.jsx  LoginKid.jsx  CreateFamily.jsx  JoinFamily.jsx
    kid/  KidHome.jsx  WeekStrip.jsx  ChoreRow.jsx  SubmitPhoto.jsx  Rewards.jsx  History.jsx
    parent/ Approvals.jsx  InstanceActions.jsx  Dashboard.jsx  ManageChores.jsx  ManageRewards.jsx
            ManageKids.jsx  FamilySettings.jsx
    components/ TabBar.jsx  StarBadge.jsx
  e2e/core-flow.spec.js
.github/workflows/deploy-kitoz-pages.yml   # modified → combined Pages deploy
```

---

### Task 1: Scaffold the PWA

**Files:**
- Create: `chore-tracker/package.json`, `vite.config.js`, `index.html`, `.env.example`, `src/main.jsx`, `src/App.jsx`, `src/styles.css`, `src/lib/supabase.js`, `src/components/TabBar.jsx`, `src/App.test.jsx`, `public/icon-192.png`, `public/icon-512.png`

**Interfaces:**
- Produces: `supabase` (default export of `src/lib/supabase.js`, created from `import.meta.env`); npm scripts `dev`, `build`, `test` (vitest run), `test:db`, `e2e`.

- [ ] **Step 1: Create package.json and install** — deps: `react@^19.1.0 react-dom@^19.1.0 react-router-dom@^7 @supabase/supabase-js@^2 recharts@^2`; devDeps: `vite@^6.3.5 @vitejs/plugin-react@^4.4.1 vite-plugin-pwa vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event pg @playwright/test`. Run `npm install` in `chore-tracker/`.
- [ ] **Step 2: Write failing test** `src/App.test.jsx`:

```jsx
test('renders the ChoreStars login screen when signed out', () => {
  render(<App />)            // api mocked: getSession → null
  expect(screen.getByRole('heading', { name: /chorestars/i })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /i'm a kid/i })).toBeInTheDocument()
})
```

- [ ] **Step 3: Run `npx vitest run src/App.test.jsx`** — Expected: FAIL (App not found).
- [ ] **Step 4: Implement** `vite.config.js` (base `/chore-tracker/`, VitePWA with manifest `{name:'ChoreStars', short_name:'ChoreStars', start_url:'/chore-tracker/', scope:'/chore-tracker/', display:'standalone'}`, `test.environment='jsdom'`), `App.jsx` with `HashRouter` (avoids Pages 404s on deep links) and a placeholder signed-out screen. Generate simple star icons (own art) for the manifest.
- [ ] **Step 5: Run `npx vitest run && npm run build`** — Expected: test PASS, `dist/manifest.webmanifest` exists.
- [ ] **Step 6: Commit** `feat(chore-tracker): scaffold PWA`

---

### Task 2: Database schema, RLS, and test harness

**Files:**
- Create: `scripts/test-db.sh`, `tests/db/shim.sql`, `tests/db/harness.js`, `supabase/config.toml`, `supabase/migrations/0001_schema.sql`, `0002_rls.sql`, `tests/db/rls.test.js`

**Interfaces:**
- Produces (SQL):
  - Tables (all with `id uuid default gen_random_uuid()` unless noted, `created_at timestamptz default now()`):
    - `families(name text, timezone text not null default 'America/Los_Angeles', cents_per_star int not null default 10 check (>0))`
    - `members(user_id uuid pk → auth.users, family_id → families, role text check in ('parent','kid'), display_name text, avatar text, username text unique null)`
    - `chores(family_id, title, emoji, stars int check (>0), time_of_day time null, repeat text check in ('daily','weekly','once'), weekdays int[] null /* 0=Sun..6=Sat, required for weekly */, due_date date null /* required for once */, starts_on date not null, active bool default true, created_by uuid)`
    - `chore_assignees(chore_id, kid_id, pk(chore_id,kid_id))`
    - `chore_instances(chore_id, family_id, day date /* the due day; for once = due_date */, window_start date /* = day, or chore.starts_on for once */, status text check in ('open','pending','approved','missed','excused') default 'open', claimed_by uuid null, decided_by uuid null, decided_at timestamptz null, stars int not null /* snapshot of chore.stars */, title text, emoji text /* snapshots */, recurring bool not null, unique(chore_id, day))`
    - `submissions(instance_id, kid_id, photo_path text, status text check in ('pending','approved','rejected'), note text, decided_by, decided_at, photo_deleted_at)`
    - `rewards(family_id, title, emoji, stars int check (>0), active bool default true)`
    - `redemptions(family_id, kid_id, kind text check in ('reward','cash'), reward_id null, title text, stars int check (>0), cents int null, status text check in ('pending','approved','declined'), decided_by, decided_at)`
    - `star_ledger(family_id, kid_id, delta int, reason text check in ('chore','chore_undo','redemption','adjustment'), instance_id null, redemption_id null, note text, created_by)`
    - `payouts(family_id, kid_id, cents int check (>0), created_by)`
    - `activity_log(family_id, actor uuid, action text, instance_id null, note text)`
    - `invites(code text pk, family_id, created_by, expires_at, used_by, used_at)`
    - `family_creation_codes(code text pk, used_by, used_at)` — RLS on, **no policies** (owner inserts via Supabase dashboard).
  - `app_now() returns timestamptz` = `coalesce(nullif(current_setting('app.now', true), '')::timestamptz, now())`
  - `family_today(fid uuid) returns date`
  - Views (`security_invoker = true`): `kid_balances(kid_id, family_id, stars)`, `money_owed(kid_id, family_id, cents)` = approved cash cents − payouts.
  - RLS helpers: `my_family() returns uuid`, `is_parent() returns bool`, `my_role() returns text` (security definer, read `members` by `auth.uid()`).
- Produces (JS, `tests/db/harness.js`): `applyMigrations(): Promise<void>`; `withTx(fn: (db) => Promise<void>)` (BEGIN … ROLLBACK); `db.q(sql, params) → rows`; `db.as(userId)` (sets `role authenticated` + `request.jwt.claim.sub`); `db.asAdmin()`; `db.at(isoTimestamp)` (sets `app.now`); `seedFamily(db, {kids: ['Maya','Leo'], parents: ['Pat']}) → {familyId, parents: {Pat: id}, kids: {Maya: id, Leo: id}}`.

- [ ] **Step 1: Write `scripts/test-db.sh`** — `start`: `initdb` into `chore-tracker/.pgdata` (gitignored) and run `pg_ctl` on port `54329` with `/usr/lib/postgresql/16/bin`; `stop`. `npm run test:db` = `vitest run tests/db` with `TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres`.
- [ ] **Step 2: Write `tests/db/shim.sql`** — roles `anon`, `authenticated`, `service_role`; `auth.users(id uuid pk, email text)`; `auth.uid()` reading `request.jwt.claim.sub`; `storage.buckets(id text pk, name, public bool)`, `storage.objects(id uuid, bucket_id, name, owner uuid)`, `storage.foldername(name text) returns text[]`. Harness applies shim, then every `supabase/migrations/*.sql` except `*_schedules.sql`, in name order.
- [ ] **Step 3: Write failing tests** `tests/db/rls.test.js`:

```js
test('a kid cannot read a sibling\'s submissions or another family\'s chores', ...)
  // seed family A (Maya, Leo) and family B (Zed); insert a submission for Leo as admin
  // as(Maya): select from submissions → 0 rows for Leo; select from chores where family_id=B → 0 rows
test('a kid cannot insert into star_ledger or update chore_instances directly', ...)
  // as(Maya): insert into star_ledger → throws /row-level security|permission denied/
test('a parent sees all kids in their family but none from another family', ...)
test('kid_balances equals the sum of ledger deltas', ...)  // ledger +3, +2, -4 → 1
test('every public table has RLS enabled', ...)
  // select relname from pg_class join pg_namespace ... where nspname='public' and relkind='r' and not relrowsecurity → []
```

- [ ] **Step 4: Run `npm run test:db`** — Expected: FAIL (tables missing).
- [ ] **Step 5: Implement `0001_schema.sql` and `0002_rls.sql`.** Kids: `select` on their family's `chores`/`rewards`/`members`, on `chore_instances` whose chore they're assigned to, and on their own `submissions`/`star_ledger`/`redemptions`/`payouts`. Parents: `select` on all of their family's rows; `insert/update` on `chores`, `chore_assignees`, `rewards`, `families` (own row). Grant table privileges to `authenticated` accordingly (no grants for writes on RPC-only tables).
- [ ] **Step 6: Run `npm run test:db`** — Expected: PASS.
- [ ] **Step 7: Commit** `feat(chore-tracker): schema, RLS, DB test harness`

---

### Task 3: Family, invites, and kid accounts

**Files:**
- Create: `supabase/migrations/0003_family_rpc.sql`, `supabase/functions/create-kid/index.ts`, `supabase/functions/reset-kid-pin/index.ts`, `tests/db/family.test.js`

**Interfaces:**
- Consumes: Task 2 tables, `harness.js`.
- Produces (RPC, all `security definer`, `search_path = public`):
  - `create_family(code text, family_name text, display_name text, tz text) returns uuid` — consumes an unused `family_creation_codes` row; caller becomes `parent`; error `'invalid_code'` otherwise; error `'already_in_family'` if caller is a member.
  - `create_invite() returns text` — parent only; 8-char code, expires in 7 days.
  - `accept_invite(code text, display_name text) returns uuid` — joins as `parent`; errors `'invalid_invite'`, `'already_in_family'`.
  - `add_kid_member(kid_user uuid, family uuid, display_name text, username text) returns void` — callable only by `service_role` (used by `create-kid`).
- Produces (Edge Functions, POST JSON, caller's JWT in `Authorization`):
  - `create-kid {display_name, username, pin}` → `{kid_id}`; verifies caller is parent; `username` matches `^[a-z0-9_]{3,20}$`; `pin` matches `^\d{6,}$`; creates auth user `{username}@kids.chorestars.invalid` with `email_confirm: true`; calls `add_kid_member`. Errors: 403 not parent, 409 username taken, 400 invalid.
  - `reset-kid-pin {kid_id, pin}` → `{ok:true}`; caller must be a parent in the kid's family.

- [ ] **Step 1: Write failing tests** `tests/db/family.test.js`: `create_family` with a valid code makes caller parent and marks code used; reusing the code → `invalid_code`; `create_invite` as kid → error; `accept_invite` joins as parent; expired invite → `invalid_invite`; `add_kid_member` as `authenticated` → permission error.
- [ ] **Step 2: Run `npm run test:db`** — Expected: FAIL.
- [ ] **Step 3: Implement `0003_family_rpc.sql`** (`revoke execute on add_kid_member from public, authenticated`).
- [ ] **Step 4: Run `npm run test:db`** — Expected: PASS.
- [ ] **Step 5: Implement both Edge Functions** with `@supabase/supabase-js` service client; validation as above. Verify with `deno check supabase/functions/*/index.ts` (or `npx supabase functions serve` if Docker images can be pulled). Record which one ran.
- [ ] **Step 6: Commit** `feat(chore-tracker): families, invites, kid accounts`

---

### Task 4: Chore instances, repeat rules, missed job

**Files:**
- Create: `supabase/migrations/0004_instances.sql`, `tests/db/instances.test.js`

**Interfaces:**
- Produces:
  - `chore_occurs_on(c chores, d date) returns bool` — daily: `d >= starts_on`; weekly: `extract(dow from d) = any(weekdays)` and `d >= starts_on`; once: false (handled separately).
  - `ensure_instances(fid uuid, d date) returns void` — idempotent (`on conflict do nothing`); for active recurring chores occurring on `d`; for active once chores, one instance with `day = due_date`, `window_start = starts_on`. Snapshots `stars`, `title`, `emoji`; `recurring = repeat <> 'once'`. Callable by any member of `fid`.
  - `run_daily_jobs() returns void` — for each family: `ensure_instances(f, family_today(f))`; set `status='missed'` where `status='open' and day < family_today(f)`.
  - `deactivate_chore(chore uuid) returns void` — parent only; sets `active=false`; deletes that chore's `open` instances with `day >= today`; never touches past instances.

- [ ] **Step 1: Write failing tests**:

```js
test('daily chore gets one instance per day, idempotently')       // ensure twice → 1 row
test('weekly Tue/Thu chore only on those days')                   // 2026-12-01 (Tue) yes, 12-02 (Wed) no
test('once chore has one instance spanning starts_on..due_date')  // window_start=11-30, day=12-06
test('open instances from yesterday become missed; pending ones do not')
test('late evening in Los Angeles is still local today', ...)
  // at('2026-12-01T07:30:00Z') (= 11:30pm Nov 30 PST): run_daily_jobs → Nov 30 instance still 'open'
  // at('2026-12-01T08:30:00Z') (= 12:30am Dec 1): → Nov 30 instance 'missed'
test('editing chore stars does not change existing instances; deactivate keeps past instances')
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run `npm run test:db`** — PASS.
- [ ] **Step 5: Commit** `feat(chore-tracker): chore instances and missed job`

---

### Task 5: Submitting and approving chores

**Files:**
- Create: `supabase/migrations/0005_submissions.sql`, `tests/db/submissions.test.js`

**Interfaces:**
- Produces:
  - `submit_chore(instance uuid, photo_path text) returns uuid` — caller must be an assigned kid; `window_start <= today <= day`; status `open` (row locked `for update`); sets instance `pending`, `claimed_by = caller`; inserts `submissions(status 'pending')`. Errors: `'not_assigned'`, `'not_today'`, `'already_taken:<display_name>'` (status not open and claimed by someone else), `'already_submitted'` (claimed by caller).
  - `decide_submission(submission uuid, approve bool, note text default null) returns void` — parent only; submission must be `pending`. Approve: submission `approved`, instance `approved`, ledger `+instance.stars` reason `'chore'` for `claimed_by`. Reject: submission `rejected` with note; instance back to `open`, `claimed_by = null` (or `missed` if `day < today`).

- [ ] **Step 1: Write failing tests**: approve adds exactly `stars` to balance; reject reopens and keeps the rejected submission with its note; resubmit after reject works same day; **shared chore: Maya submits, then Leo submits → error starting `already_taken:Maya`**; kid not assigned → `not_assigned`; submitting a past-day instance → `not_today`; kid calling `decide_submission` → error.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(chore-tracker): submit and approve chores`

---

### Task 6: Parent overrides

**Files:**
- Create: `supabase/migrations/0006_overrides.sql`, `tests/db/overrides.test.js`

**Interfaces:**
- Produces (parent only; each writes `activity_log(action, instance_id, note)` with `action` ∈ `'mark_done'|'excuse'|'undo'`):
  - `override_mark_done(instance uuid, kid uuid default null, note text default null)` — from `open|missed|pending`; for a shared chore `kid` is required (error `'kid_required'`), else defaults to the sole assignee; any pending submission becomes `approved`; ledger `+stars` reason `'chore'`.
  - `override_excuse(instance uuid, note text default null)` — from `open|missed` → `excused`.
  - `override_undo(instance uuid, note text default null)` — from `approved` → `open` if `day >= today` else `missed`; ledger `-stars` reason `'chore_undo'` for the previous `claimed_by`; clears `claimed_by`. Balance may go negative.

- [ ] **Step 1: Write failing tests**: mark-done on missed adds stars and logs; mark-done on shared without kid → `kid_required`; excuse from pending → error; undo returns balance to prior value and allows negative (balance 2, undo 3-star chore → −1); undo on past day → `missed`; every override has an `activity_log` row with the parent's id.
- [ ] **Step 2–4: Run (FAIL) → implement → run (PASS).**
- [ ] **Step 5: Commit** `feat(chore-tracker): parent overrides`

---

### Task 7: Rewards, cash-outs, payouts, adjustments

**Files:**
- Create: `supabase/migrations/0007_rewards.sql`, `tests/db/rewards.test.js`

**Interfaces:**
- Produces:
  - `available_stars(kid uuid) returns int` = balance − sum(stars of that kid's `pending` redemptions).
  - `request_redemption(kind text, reward uuid default null, stars int default null) returns uuid` — kid only. `reward`: stars from the active reward, title snapshot. `cash`: `stars` required, `cents = stars * cents_per_star`, title `'Cash out'`. Locks the kid's `members` row `for update` so concurrent requests serialize. Error `'not_enough_stars'` if `stars > available_stars`.
  - `decide_redemption(redemption uuid, approve bool) returns void` — parent only; on approve ledger `-stars` reason `'redemption'`.
  - `mark_paid(kid uuid) returns int` — parent only; inserts a payout for the full `money_owed`; returns cents; error `'nothing_owed'`.
  - `adjust_stars(kid uuid, delta int, note text) returns void` — parent only; `note` required (error `'note_required'`); reason `'adjustment'`.

- [ ] **Step 1: Write failing tests**: balance 10, request 6 then 6 → second `not_enough_stars`; decline releases the hold; approve deducts; cash 20 stars at default rate → `cents = 200` and `money_owed = 200`; `mark_paid` returns 200 and owed becomes 0; second `mark_paid` → `nothing_owed`; adjust without note → `note_required`.
- [ ] **Step 2–4: Run (FAIL) → implement → run (PASS).**
- [ ] **Step 5: Commit** `feat(chore-tracker): rewards, cash-outs, payouts`

---

### Task 8: Photo storage and 30-day purge

**Files:**
- Create: `supabase/migrations/0008_storage.sql`, `supabase/functions/purge-photos/index.ts`, `tests/db/storage.test.js`

**Interfaces:**
- Produces:
  - Bucket `proofs` (private). Policies on `storage.objects`: insert allowed for a kid only when `foldername(name) = [my_family(), auth.uid()]`; select allowed for parents of `foldername[1]` and for the kid in `foldername[2]`.
  - `photos_to_purge() returns table(submission_id uuid, photo_path text)` — `decided_at < app_now() - interval '30 days' and photo_deleted_at is null`; `service_role` only.
  - `mark_photos_purged(ids uuid[]) returns void` — `service_role` only.
  - Edge Function `purge-photos` (no body): calls `photos_to_purge`, removes paths via `storage.from('proofs').remove()` in batches of 100, then `mark_photos_purged`. Returns `{purged: n}`.

- [ ] **Step 1: Write failing tests**: Maya can insert `proofs/{family}/{maya}/x.jpg` but not `{family}/{leo}/x.jpg`; Leo can't select Maya's object; parent can; `photos_to_purge` at day 31 returns the row, at day 29 doesn't.
- [ ] **Step 2–4: Run (FAIL) → implement → run (PASS).** `deno check` the function.
- [ ] **Step 5: Commit** `feat(chore-tracker): proof photo storage and purge`

---

### Task 9: Date and stats libraries

**Files:**
- Create: `src/lib/time.js`, `src/lib/stats.js`, `src/lib/time.test.js`, `src/lib/stats.test.js`

**Interfaces:**
- Produces:
  - `localToday(timezone: string, now?: Date) → 'YYYY-MM-DD'` (via `Intl.DateTimeFormat('en-CA', {timeZone})`)
  - `weekDays(today: string) → string[7]` (Sun..Sat containing `today`)
  - `addDays(day: string, n: number) → string`
  - Instance shape used by stats: `{day, status, claimed_by, recurring, assignees: string[], chore_id, title}`
  - `outcomeFor(inst, kidId) → 'done'|'missed'|'skip'` — `done`: approved and claimed by kid; `missed`: status `missed` and kid in assignees; else `skip` (excused, pending, open, sibling-claimed).
  - `completionRate(instances, kidId, from, to) → number|null` — done ÷ (done+missed), null if denominator 0.
  - `streak(instances, kidId, today) → number` — walk days back from `today`; consider only `recurring` instances; per day: if every non-skip outcome is `done` and at least one → +1; if any `missed` → stop; days with only `skip` (none, pending, excused, sibling) → skip without breaking; `today` with any `open` own chore → skip.
  - `mostMissed(instances, kidId, from, to) → {title, missed, total}[]` sorted by missed desc, top 3, only missed ≥ 1.
  - `rejectedCount(submissions, kidId, from, to) → number`
  - `weeklyTrend(instances, kidIds, today, weeks = 8) → {week: 'YYYY-MM-DD', [kidId]: rate|null}[]`

- [ ] **Step 1: Write failing tests** with the spec's example values, including: `localToday('America/Los_Angeles', new Date('2026-12-01T07:30:00Z')) === '2026-11-30'`; 11 done + 1 missed → `11/12`; streak where yesterday has only excused chores and the day before is all done → continues across; pending day doesn't break; sibling-claimed shared chore is `skip`; missed shared chore counts as missed for every assignee.
- [ ] **Step 2–4: Run `npx vitest run src/lib`** (FAIL) → implement → (PASS).
- [ ] **Step 5: Commit** `feat(chore-tracker): date and dashboard stats`

---

### Task 10: API layer and sign-in flows

**Files:**
- Create: `src/api/index.js`, `src/auth/AuthProvider.jsx`, `LoginParent.jsx`, `LoginKid.jsx`, `CreateFamily.jsx`, `JoinFamily.jsx`, `src/auth/auth.test.jsx`
- Modify: `src/App.jsx` (routes)

**Interfaces:**
- Produces (`src/api/index.js`; every function returns data or throws `Error(message)` where message is the RPC error code from Tasks 3–8):
  - Auth: `getSession()`, `onAuthChange(cb)`, `signInParent(email, password)`, `signUpParent(email, password)`, `signInKid(username, pin)`, `signOut()`
  - `getMe() → {user_id, family_id, role, display_name, family: {name, timezone, cents_per_star}} | null`
  - Family: `createFamily(code, familyName, displayName, tz)`, `createInvite()`, `acceptInvite(code, displayName)`, `updateFamily({timezone, cents_per_star, name})`
  - Kids: `listMembers()`, `createKid({display_name, username, pin})`, `resetKidPin(kidId, pin)`
  - Chores: `listChores()`, `saveChore(chore, assigneeIds)`, `deactivateChore(id)`, `ensureInstances(day)`, `listInstances(from, to)` (joins assignees), `submitChore(instanceId, blob)` (uploads then RPC), `photoUrl(path)` (signed URL, 1h)
  - Approvals/overrides: `listPendingSubmissions()`, `decideSubmission(id, approve, note)`, `markDone(instanceId, kidId, note)`, `excuse(instanceId, note)`, `undoApproval(instanceId, note)`, `listSubmissions(from, to)`
  - Rewards: `listRewards()`, `saveReward(r)`, `requestRedemption(kind, rewardId, stars)`, `listRedemptions({status})`, `decideRedemption(id, approve)`, `markPaid(kidId)`, `adjustStars(kidId, delta, note)`
  - Balances/history: `getBalances() → {[kidId]: {stars, available, owedCents}}`, `listLedger(kidId)`, `listPayouts(kidId)`
  - Realtime: `subscribeFamily(familyId, onChange) → unsubscribe` (postgres_changes on `chore_instances`, `submissions`, `redemptions`)
- Routes: `/` → redirect by role; `/login`, `/kid-login`, `/create-family`, `/join/:code`; `/kid/*`, `/parent/*` guarded by role.

- [ ] **Step 1: Write failing tests** (api mocked with `vi.mock('../api')`): kid login calls `signInKid('maya','123456')` and lands on `/kid`; wrong PIN shows "Wrong username or PIN"; signed-in user with no family sees Create/Join choices; `invalid_code` shows "That family code isn't valid."
- [ ] **Step 2–4: Run (FAIL) → implement → run `npx vitest run`** (PASS).
- [ ] **Step 5: Commit** `feat(chore-tracker): API layer and sign-in`

---

### Task 11: Kid screens

**Files:**
- Create: `src/lib/image.js`, `src/kid/KidHome.jsx`, `WeekStrip.jsx`, `ChoreRow.jsx`, `SubmitPhoto.jsx`, `Rewards.jsx`, `History.jsx`, `src/components/StarBadge.jsx`, `src/kid/kid.test.jsx`, `src/lib/image.test.js`

**Interfaces:**
- Consumes: Task 10 API, Task 9 `localToday`, `weekDays`.
- Produces: `compressImage(file: File, maxSide = 1280, quality = 0.7) → Promise<Blob>` (canvas, `image/jpeg`).
- Behavior: on load `ensureInstances(today)` then `listInstances(weekStart, weekEnd)`. Row states: approved ✓, pending ⏳ "Waiting on parent", open 📷 "Tap to submit", rejected-reopened shows parent's note, shared claimed by sibling "Taken by {name}" (disabled), missed/excused greyed. Only today's (and in-window once) rows are tappable. `SubmitPhoto` uses `<input type="file" accept="image/*" capture="environment">`. Rewards: list, "Cash out" with star stepper showing dollars, pending requests, buttons disabled above `available`. History: ledger + payouts, newest first.

- [ ] **Step 1: Write failing tests**: tapping an open chore → choose file → `submitChore` called with a Blob → row shows "Waiting on parent"; **`submitChore` rejects (network) → row stays open and "Upload failed, try again" shows; retry succeeds**; `already_taken:Maya` → "Already taken by Maya"; yesterday's row has no submit button; reward costing more than `available` is disabled; `compressImage` on a 4000×3000 image yields 1280×960 (mock canvas).
- [ ] **Step 2–4: Run (FAIL) → implement → run** (PASS).
- [ ] **Step 5: Commit** `feat(chore-tracker): kid screens`

---

### Task 12: Parent approvals inbox and overrides

**Files:**
- Create: `src/parent/Approvals.jsx`, `src/parent/InstanceActions.jsx`, `src/parent/approvals.test.jsx`

**Interfaces:**
- Consumes: Task 10 API (`listPendingSubmissions`, `decideSubmission`, `listRedemptions`, `decideRedemption`, `getBalances`, `markPaid`, `markDone`, `excuse`, `undoApproval`, `subscribeFamily`).
- Produces: `<InstanceActions instance kids onDone />` — menu showing only actions valid for the status (mark done / excuse / undo), with optional note and a kid picker for shared chores. Reused by Dashboard (Task 14) and a "Today" list in Approvals.
- Behavior: three sections — Photos to review (photo, kid, chore, Approve / Send back with note), Requests (reward/cash with Approve / Decline), Money owed (per kid, "Mark paid $X.XX" with confirm). Tab badge = pending photos + pending requests. Live refresh via `subscribeFamily`.

- [ ] **Step 1: Write failing tests**: approve removes the card and calls `decideSubmission(id, true, null)`; "Send back" requires a note; realtime callback triggers refetch; `InstanceActions` on an approved instance offers only Undo; mark done on shared chore requires picking a kid; Mark paid shows "$4.50" for 450 cents.
- [ ] **Step 2–4: Run (FAIL) → implement → run** (PASS).
- [ ] **Step 5: Commit** `feat(chore-tracker): parent approvals and overrides`

---

### Task 13: Parent management screens

**Files:**
- Create: `src/parent/ManageChores.jsx`, `ManageRewards.jsx`, `ManageKids.jsx`, `FamilySettings.jsx`, `src/parent/manage.test.jsx`

**Interfaces:**
- Consumes: Task 10 API.
- Behavior: Chore form fields title, emoji, stars (≥1), time (optional), repeat (Every day / Certain days → weekday toggles, ≥1 required / One time → due date ≥ today), assignees (≥1 kid; 2+ = shared, labeled "Shared"). Delete = `deactivateChore` with confirm "Past history is kept." Kids: add (name, username, 6+ digit PIN), reset PIN, "Adjust stars" (± amount, note required → `adjustStars`). Settings: family name, time zone (select of IANA zones), stars per dollar (stored as `cents_per_star = 100 / starsPerDollar`, must divide evenly — options 1, 2, 4, 5, 10, 20, 25, 50, 100), "Invite a parent" → shows link `…/chore-tracker/#/join/{code}`.

- [ ] **Step 1: Write failing tests**: weekly with no days → "Pick at least one day" and no save; two assignees shows "Shared"; `saveChore` payload for once chore has `due_date` and no `weekdays`; username taken (409) → "That username is taken"; choosing 10 stars per dollar saves `cents_per_star: 10`.
- [ ] **Step 2–4: Run (FAIL) → implement → run** (PASS).
- [ ] **Step 5: Commit** `feat(chore-tracker): manage chores, rewards, kids, settings`

---

### Task 14: Parent dashboard

**Files:**
- Create: `src/parent/Dashboard.jsx`, `src/parent/dashboard.test.jsx`

**Interfaces:**
- Consumes: Task 9 stats functions, Task 10 `listInstances`, `listSubmissions`, `getBalances`, Task 12 `InstanceActions`.
- Behavior: per-kid cards: completion this week and this month (`—` when null), arrow ▲/▼ vs. last week, streak "N days", rejected photos this week, stars balance (red if negative), owed. "Most missed" list per kid (last 30 days). Weekly trend line chart (8 weeks, one line per kid, recharts). Tapping a kid opens their last 14 days of instances with `InstanceActions`.

- [ ] **Step 1: Write failing test**: with fixture instances (Maya 11 done/1 missed this week) shows "92%"; negative balance renders with the `negative` class; kid with no chores shows "—".
- [ ] **Step 2–4: Run (FAIL) → implement → run** (PASS).
- [ ] **Step 5: Commit** `feat(chore-tracker): parent dashboard`

---

### Task 15: Push notifications

**Files:**
- Create: `supabase/migrations/0009_push.sql`, `supabase/functions/send-push/index.ts`, `src/lib/push.js`, `src/lib/push.test.js`, `tests/db/push.test.js`
- Modify: `vite.config.js` (PWA `injectManifest` with a `src/sw.js` that handles `push` and `notificationclick`), `src/parent/FamilySettings.jsx` and kid History screen (Enable notifications button)

**Interfaces:**
- Produces:
  - Table `push_subscriptions(user_id, endpoint text unique, p256dh, auth)`; RLS: user manages only their own rows.
  - `notification_targets(event text, row_id uuid) returns table(user_id uuid, title text, body text, url text)` — `service_role` only. Events: `'submission_pending'` → all parents ("Maya sent a photo: Make bed", `#/parent/approvals`); `'submission_decided'` → the kid ("Approved! +2 ⭐" / "Sent back: {note}"); `'redemption_pending'` → parents; `'redemption_decided'` → kid.
  - Triggers on `submissions` and `redemptions` insert/update call `send-push` via `pg_net` (defined in `0090_schedules.sql`, since `pg_net` is Supabase-only).
  - `send-push {event, row_id}` → looks up targets + subscriptions, sends with VAPID keys from secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`; deletes subscriptions that return 404/410.
  - `enablePush() → Promise<'enabled'|'denied'|'needs-home-screen'|'unsupported'>` — returns `'needs-home-screen'` on iOS Safari when not `navigator.standalone`, and the UI then shows "Add ChoreStars to your Home Screen to get notifications."
- [ ] **Step 1: Write failing tests**: `notification_targets('submission_pending', id)` returns both parents and not the kid; iOS non-standalone → `'needs-home-screen'`.
- [ ] **Step 2–4: Run (FAIL) → implement → run** (PASS); `deno check` the function.
- [ ] **Step 5: Commit** `feat(chore-tracker): push notifications`

---

### Task 16: Schedules, deploy, e2e, README

**Files:**
- Create: `supabase/migrations/0090_schedules.sql`, `e2e/core-flow.spec.js`, `playwright.config.js`, `README.md`
- Modify: `.github/workflows/deploy-kitoz-pages.yml`, root `.gitignore` (add `chore-tracker/.pgdata`, `chore-tracker/.env`)

**Interfaces:**
- `0090_schedules.sql`: `create extension if not exists pg_cron, pg_net`; cron `'5 * * * *'` → `select run_daily_jobs()` (hourly, so each family's midnight is caught within an hour); cron `'17 3 * * *'` → `net.http_post` to `purge-photos`; push triggers from Task 15. Function URL and service key read from Supabase Vault secrets `project_url`, `service_role_key`.
- Workflow: also trigger on `chore-tracker/**`; job steps: checkout → setup-node 22 → `npm ci && npm run build` in `chore-tracker` with `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` from repo **variables** → assemble `_site/` = contents of `kitoz-burger/` + `chore-tracker/dist` copied to `_site/chore-tracker/` → upload `_site`. Keep the existing branch list and add the build step before upload.
- README: what it is, owner setup steps (create Supabase project; `supabase link`, `supabase db push`, `supabase functions deploy`; set VAPID + Vault secrets; insert a row into `family_creation_codes`; add repo variables; enable Pages), local dev, tests.

- [ ] **Step 1: Write e2e** `e2e/core-flow.spec.js`: parent creates family with a seeded code → adds kid Maya → adds daily chore "Make bed" 2⭐ → kid logs in → submits photo (fixture jpg) → parent approves → kid sees ⭐ 2. Runs against local Supabase (`npx supabase start`).
- [ ] **Step 2: Run `npx supabase start && npx supabase db reset && npm run e2e -- --trace off`** — Expected: PASS. If Docker images can't be pulled in this environment, record that e2e was not run and why; do not fake it.
- [ ] **Step 3: Verify the Pages build locally** — run the workflow's assemble steps in a scratch dir; Expected: `_site/index.html` is Kitoz Burger's, `_site/chore-tracker/index.html` exists and references `/chore-tracker/assets/…`.
- [ ] **Step 4: Run the full suite** `npm run test:db && npx vitest run && npm run build` — all PASS.
- [ ] **Step 5: Commit** `feat(chore-tracker): schedules, combined Pages deploy, e2e, README`
