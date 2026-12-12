# Kitchen Screen + Family Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a view-only kitchen screen (`#/kitchen`) to ChoreStars showing the clock, date, weather for today and tomorrow, each kid's chores for today and rotating family photos, plus photo sharing for parents and kids.

**Architecture:** A third member role, `kitchen`, gets read-only RLS access to its family's chores and approved photos. A new `family_photos` table and private bucket hold shared photos; kids' photos go through parent approval via security-definer RPCs, the same way chore photos do. The kitchen page is pure client code: data comes from Supabase (with realtime), weather straight from Open-Meteo, and the display logic sits in small pure modules with unit tests.

**Tech Stack:** React 19, Vite 6 + vite-plugin-pwa, react-router-dom 7 (HashRouter), Supabase (Postgres RLS, Storage, Realtime, Edge Functions in Deno), Vitest + Testing Library, Playwright, Open-Meteo forecast and geocoding APIs.

**Spec:** `docs/superpowers/specs/2026-12-12-kitchen-screen-design.md`

## Global Constraints

- All Supabase calls go in `src/api/index.js`. Screens are tested with that module mocked.
- Every status- or ownership-changing write is a `security definer` RPC with `set search_path = public`. Revoke it from `public, anon, authenticated`, then grant only what's needed.
- Every new table has RLS on, and `anon` gets nothing.
- Every new UI string goes in both `src/i18n/en.js` and `src/i18n/es.js`.
- Migrations run in filename order. Files ending `_schedules.sql` are Supabase-only (triggers, cron, realtime publication) and are skipped by the local test DB.
- Photos: `compressImage(file, 1600, 0.75)`. Paths are `{family_id}/{uploader_id}/{uuid}.jpg` in bucket `family-photos`, which is private, accepts the same 5 MB / mime limits as `proofs`, and has no auto-delete for approved photos.
- Kitchen display: 12-hour time in the family `timezone`. Weather refreshes every 30 min. Photos rotate every 20 s, and the photo list refreshes every 15 min. Night mode runs 22:00–06:00 family time. Chores re-fetch every 5 min and at local midnight. The page reloads daily at 03:00. Temperatures are in °F.
- Kid cards count only single-assignee chores, and excused rows are excluded from Y. The Shared card counts multi-assignee chores.
- Exit from the kitchen screen requires a parent's email and password, then deletes the kitchen account.
- One kitchen account per family. Its synthetic email is `kitchen-<family_id>@kitchen.chorestars.invalid`.

## Review Focus

1. **Midnight while the screen is on:** the cards switch to the new day's chores without a manual reload. Tested in Task 6 (`rolls over to the new day at local midnight`).
2. **Network or token loss overnight:** the screen keeps the last data, shows the offline mark, and recovers on reconnect, with no blank screen or error page. Tested in Task 6 (`keeps last data and shows offline when a fetch fails`).
3. **A photo on screen is hidden, deleted, or its signed URL expires:** the panel skips to the next photo with no broken-image icon. URLs are re-signed when the list refreshes, which is well inside their 1 h lifetime. Tested in Task 6 (`skips a photo that fails to load`) and Task 3 (`hidden photo disappears for the kitchen`).
4. **A kid with no chores today, no shared chores, or no photos yet:** a kid card says "No chores today", the Shared card is omitted, and the photo panel shows its empty state. Tested in Task 5 (`groupForKitchen` empty cases) and Task 6.
5. **Tapping "Set up kitchen screen" when one already exists, or twice quickly:** the old kitchen account is replaced and exactly one remains. Tested in Task 2 (`create-kitchen replaces an existing kitchen account`).

---

### Task 1: Kitchen role and read-only rules

**Files:**
- Create: `supabase/migrations/0017_kitchen_role.sql`
- Create: `tests/db/kitchen.test.js`
- Modify: `tests/db/harness.js` (`seedFamily` option `kitchen: true`, which adds a kitchen member and returns `fam.kitchen`)

**Interfaces:**
- Produces (SQL):
  - `members.role` check allows `'kitchen'`.
  - `add_kitchen_member(kitchen_user uuid, family uuid, lang text default 'en') returns void`, service_role only. It inserts the role `kitchen` with display name `'Kitchen'` and the given language. Task 2 passes the calling parent's language.
  - `kitchen_status() returns table(user_id uuid, created_at timestamptz)`, parents only (`require_parent()`).
  - A `chore_instances` select policy for `my_role() = 'kitchen' and family_id = my_family()`.

- [ ] **Step 1: Write failing tests in `tests/db/kitchen.test.js`**
  - `kitchen sees every kid's chore instances for its family`: `seedToday` with `assignees: ['Maya']` plus a chore for Leo. As `fam.kitchen`, `select count(*) from chore_instances` = 2.
  - `kitchen cannot see another family's data`: with a second `seedFamily`, the count for the other family's rows = 0 in `chore_instances`, `members` and `families`.
  - `kitchen cannot read money or proof data`: as the kitchen account, `star_ledger`, `submissions`, `redemptions`, `payouts` each return 0 rows, even after seeding one approved chore.
  - `kitchen cannot write`: as the kitchen account, `db.err` is non-null for `update chore_instances set status='approved'`, `insert into chores(...)`, `update families set name='x'`, `update members set role='parent' where user_id=<kitchen>`.
  - `kitchen cannot call parent or kid RPCs`: errors match for `decide_submission`, `override_mark_done`, `adjust_stars`, `submit_chore`, `create_invite`. `set_my_language('es')` succeeds.
  - `only parents can see kitchen status`: as a parent, `kitchen_status()` returns 1 row. As a kid, it errors.

- [ ] **Step 2: Run them and confirm they fail**

  Run: `npm run db:start && npm run test:db -- kitchen`
  Expected: FAIL. The role check rejects `'kitchen'` in the harness seed.

- [ ] **Step 3: Write `0017_kitchen_role.sql` and the harness option**

  Drop and re-add the `members_role_check` constraint. Add the kitchen select policy on `chore_instances`. The existing family-wide select policies already cover `chores`, `chore_assignees`, `members` and `families`. Verify that existing write policies require `is_parent()` or the role `kid`, and if any allows "any family member", tighten it to exclude `kitchen`. Then add the two functions with revokes and grants.

- [ ] **Step 4: Run the full DB suite**

  Run: `npm run test:db`
  Expected: all PASS, including the existing `rls.test.js` and `security.test.js`.

- [ ] **Step 5: Commit**

  `git add supabase/migrations/0017_kitchen_role.sql tests/db/kitchen.test.js tests/db/harness.js && git commit -m "Add read-only kitchen role"`

### Task 2: Kitchen account Edge Functions

**Files:**
- Create: `supabase/functions/_shared/kitchen.ts`, `supabase/functions/_shared/kitchen_test.ts`
- Create: `supabase/functions/create-kitchen/index.ts`, `supabase/functions/remove-kitchen/index.ts`
- Modify: `src/api/index.js`, `README.md` (deploy command lists the two new functions)

**Interfaces:**
- Consumes: `add_kitchen_member`, `kitchen_status` (Task 1). `callerParent`, `serviceClient`, `json`, `cors` from `_shared/http.ts`.
- Produces:
  - `_shared/kitchen.ts`: `kitchenEmail(familyId: string): string` and `randomPassword(bytes = 32): string` (base64url from `crypto.getRandomValues`).
  - `POST create-kitchen` (parent JWT) → `{ email, password }`. It deletes any existing kitchen member and auth user for the family first, then creates the new ones.
  - `POST remove-kitchen` (parent JWT) → `{ removed: boolean }`.
  - api: `createKitchen(): Promise<{email,password}>`, `removeKitchen(): Promise<void>`, `getKitchenStatus(): Promise<{user_id, created_at} | null>`, `signInKitchen(email, password): Promise<void>`.

- [ ] **Step 1: Write failing Deno tests in `kitchen_test.ts`**
  - `kitchenEmail` returns `kitchen-<id>@kitchen.chorestars.invalid`.
  - `randomPassword()` is ≥ 40 chars, is URL-safe, and two calls differ.

- [ ] **Step 2: Run and confirm failure**

  Run: `npm run test:fn`
  Expected: FAIL (module not found).

- [ ] **Step 3: Implement `_shared/kitchen.ts` and both functions**

  Follow `create-kid/index.ts`. In `create-kitchen`, look up the existing kitchen member (`role='kitchen'`, `family_id`). If one exists, call `admin.auth.admin.deleteUser`, and the member row cascades or gets deleted explicitly. Then call `createUser` with `email_confirm: true`, then `add_kitchen_member` with the parent's `language`. If adding the member fails, delete the new user. Return the credentials only in that response and never log them. `remove-kitchen` deletes the same way.

- [ ] **Step 4: Add a Deno test for replacement logic**

  Extract `replaceKitchen(admin-like, familyId, lang)` into `_shared/kitchen.ts` with an injected client. Test `create-kitchen replaces an existing kitchen account`: a fake client already holding one kitchen user ends with exactly one, and `deleteUser` was called with the old id.

- [ ] **Step 5: Run and type-check**

  Run: `npm run test:fn && npm run check:fn`
  Expected: PASS, no type errors.

- [ ] **Step 6: Commit**

  `git commit -am "Add create-kitchen and remove-kitchen functions"`, after `git add` of the new files.

### Task 3: Family photos data, rules and notifications

**Files:**
- Create: `supabase/migrations/0018_family_photos.sql`
- Create: `supabase/migrations/0092_photo_schedules.sql` (push trigger on `family_photos`, plus adding the table to the `supabase_realtime` publication, guarded like `0090`)
- Create: `tests/db/photos.test.js`
- Modify: `tests/db/test-helpers.sql` (`test_family_photo() returns text`, like `test_photo()` but in bucket `family-photos`)
- Modify: `supabase/functions/_shared/push.ts` (EVENTS += `'photo_pending', 'photo_decided'`), `supabase/functions/purge-photos/index.ts`

**Interfaces:**
- Produces (SQL):
  - Table `family_photos(id, family_id, uploaded_by, photo_path, status check in ('pending','approved','declined'), hidden bool default false, decided_by, decided_at, created_at)`.
  - Bucket `family-photos`, with storage policies: insert into your own folder (parent or kid). Parents select the whole family folder. Kids select their own folder. Kitchen selects only paths with an approved, non-hidden row.
  - Table select policy: parents see all of the family's photos, kids see `uploaded_by = auth.uid()`, kitchen sees `status='approved' and not hidden`. There's no direct insert, update or delete grant.
  - RPCs (authenticated):
    - `share_photo(photo_path text) returns uuid`: kid only, status `pending`.
    - `add_photo(photo_path text) returns uuid`: parent only, status `approved`.
    - `decide_photo(photo uuid, approve boolean) returns void`: parent only, pending only.
    - `set_photo_hidden(photo uuid, hidden boolean) returns void`: parent only.
    - `delete_photo(photo uuid) returns text`: a parent can delete any photo, a kid only their own pending one. It returns the `photo_path` so the client removes the file.

    All of them validate that the path is in the caller's own folder and exists in `storage.objects`, raising `invalid_photo` otherwise, the same as `submit_chore` in `0016`.
  - `push_event` handles `tbl = 'family_photos'`: insert with `pending` → `photo_pending`, pending→other → `photo_decided`. `notification_targets` gets both events (parents get "<kid> shared a photo", "<kid> compartió una foto", url `#/parent`. The kid gets "Photo approved" / "Photo not approved", url `#/kid/photos`, in each person's language).
  - Service-role functions `declined_photos_to_purge() returns table(id uuid, photo_path text)` (declined more than 7 days ago), `delete_family_photo_rows(ids uuid[])`, and `orphan_family_photos() returns table(name text)` (files older than 1 day with no row).

- [ ] **Step 1: Write failing tests in `tests/db/photos.test.js`**
  - `a kid's shared photo is pending and invisible to the kitchen until approved`
  - `a parent's photo is approved immediately`
  - `kids cannot see a sibling's photos`
  - `kids cannot approve photos`: `decide_photo` errors for a kid.
  - `share_photo rejects a path outside the kid's folder`: matches `invalid_photo`.
  - `hidden photo disappears for the kitchen`
  - `a kid can delete only their own pending photo`
  - `the kitchen can read only approved, non-hidden photo files`: `storage.objects` select as the kitchen account.
  - `declined photos older than 7 days are listed for purge`: uses `db.at`.
  - `push_event maps family_photos changes`: `photo_pending` / `photo_decided` / null cases.
  - `notification_targets for photo_pending targets every parent in their language`

- [ ] **Step 2: Run them and confirm they fail**

  Run: `npm run test:db -- photos`
  Expected: FAIL (relation `family_photos` does not exist).

- [ ] **Step 3: Write `0018_family_photos.sql`, `0092_photo_schedules.sql`, and the test helper**

  `0092` uses the same `notify_push()` trigger as `0090`: `after insert or update of status on public.family_photos`.

- [ ] **Step 4: Extend `purge-photos`**

  After the proof-photo passes, remove declined family photos (storage first, then `delete_family_photo_rows`), then the orphan family photos, in batches of 100. Add `declinedRemoved` and `familyOrphansRemoved` to the JSON response.

- [ ] **Step 5: Run everything**

  Run: `npm run test:db && npm run test:fn && npm run check:fn`
  Expected: all PASS.

- [ ] **Step 6: Commit**

  `git add` the new files, then `git commit -am "Add family photos with parent approval"`

### Task 4: Weather location in Family Settings

**Files:**
- Create: `supabase/migrations/0019_weather_location.sql`, `src/lib/weather.js`, `src/lib/weather.test.js`, `src/parent/WeatherLocation.jsx`
- Modify: `src/parent/FamilySettings.jsx`, `src/api/index.js` (`getMe` selects the new family columns), `src/i18n/en.js`, `src/i18n/es.js`, `src/parent/manage.test.jsx`

**Interfaces:**
- Produces:
  - `families.weather_place text`, `weather_lat double precision`, `weather_lon double precision`, all nullable, with `grant update (weather_place, weather_lat, weather_lon) on families to authenticated`. The `families_update` policy already limits this to parents.
  - `src/lib/weather.js`:
    - `searchPlaces(name: string, fetchFn = fetch): Promise<Array<{name, admin1, country, latitude, longitude}>>`, which calls `https://geocoding-api.open-meteo.com/v1/search?name=<encoded>&count=5&language=en&format=json`.
    - `fetchForecast(lat, lon, fetchFn = fetch): Promise<{today: Day, tomorrow: Day}>`, which calls `https://api.open-meteo.com/v1/forecast?latitude=<lat>&longitude=<lon>&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&forecast_days=2`.
    - `Day = {code: number, high: number, low: number, rain: number, icon: string, label: string}`, with highs and lows rounded to whole degrees.
    - `weatherIcon(code: number): {icon: string, label: string}`, where the label is an i18n key such as `weather.clear`.
  - `me.family.weather_place/lat/lon` are available to every screen.

- [ ] **Step 1: Write failing tests**

  In `weather.test.js`:
  - `fetchForecast parses two days` with a mocked JSON: `{ daily: { weather_code:[0,61], temperature_2m_max:[61.4,55.2], temperature_2m_min:[42.1,43.6], precipitation_probability_max:[10,70] } }` gives `today {high:61, low:42, rain:10}` and `tomorrow {high:55, low:44, rain:70}`.
  - `fetchForecast throws on non-200`.
  - `weatherIcon maps 0, 2, 3, 45, 61, 71, 95 and falls back for unknown codes`.
  - `searchPlaces encodes the name and returns results`.

  In `manage.test.jsx`:
  - `parent can search and save a weather location`: typing "Stockton" and picking the result calls `api.updateFamily(familyId, { weather_place: 'Stockton, California', weather_lat: 37.9577, weather_lon: -121.2908 })`.

- [ ] **Step 2: Run and confirm failure**

  Run: `npx vitest run src/lib/weather.test.js src/parent/manage.test.jsx`
  Expected: FAIL.

- [ ] **Step 3: Implement the migration, `weather.js` and `WeatherLocation.jsx`, and render it inside `FamilySettings`**

  The place label is `name, admin1`.

- [ ] **Step 4: Run tests**

  Run: `npm test && npm run test:db`
  Expected: PASS.

- [ ] **Step 5: Commit**

  `git commit -am "Add weather location to family settings"`, after adding the new files.

### Task 5: Kitchen display logic

**Files:**
- Create: `src/lib/kitchen.js`, `src/lib/kitchen.test.js`

**Interfaces:**
- Consumes: the `listInstances(from, to)` row shape (`status`, `assignees[]`, `claimed_by`, `emoji`, `title`, `title_es`, `window_start`, `day`). Members come from `listMembers()`.
- Produces:
  - `groupForKitchen(instances, members, today: 'YYYY-MM-DD'): { kids: Array<{kid, rows, done, total}>, shared: {rows, done, total} | null }`. It keeps only `window_start <= today <= day`. Kids are ordered by `display_name`. Rows are sorted to-do first, then waiting, then done, then excused. `done` counts approved, and `total` excludes excused. `shared` is null when there are no multi-assignee rows.
  - `rowState(instance): 'done' | 'waiting' | 'todo' | 'excused'`.
  - `isNight(timezone: string, now: Date): boolean`, true for local hours 22–23 and 0–5.
  - `msUntilLocalTime(timezone, hour: number, now: Date): number`, used for the midnight re-fetch and the 03:00 reload.
  - `photoOrder(photos: Array<{id, created_at}>, random = Math.random): photos`: the 10 newest by `created_at` first, then the rest shuffled with Fisher-Yates using `random`.

- [ ] **Step 1: Write failing tests**
  - `groups single-assignee chores per kid and multi-assignee into shared`
  - `excludes excused from total and sorts todo, waiting, done, excused`
  - `includes one-time chores whose window covers today and drops others`
  - `a kid with no chores gets an empty card, and shared is null when there are none`
  - `the kitchen member and parents never get a card` (only `role === 'kid'`)
  - `isNight` is true at 22:00 and 05:59 and false at 06:00 and 21:59 in `America/Los_Angeles`, using fixed UTC instants.
  - `msUntilLocalTime` gives midnight from 23:30 LA = 30 min, and handles the DST day 2027-03-14.
  - `photoOrder` puts the 10 newest first and has a deterministic shuffle with a seeded `random`.

- [ ] **Step 2: Run and confirm failure**

  Run: `npx vitest run src/lib/kitchen.test.js`
  Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/kitchen.js`**

  Use `localToday` from `src/lib/time.js` and `Intl.DateTimeFormat` with `timeZone` for the local hour.

- [ ] **Step 4: Run and confirm pass**

  Same command. Expected: PASS.

- [ ] **Step 5: Commit**

  `git add src/lib/kitchen.js src/lib/kitchen.test.js && git commit -m "Add kitchen display logic"`

### Task 6: Kitchen screen and routing

**Files:**
- Create: `src/kitchen/KitchenScreen.jsx`, `src/kitchen/Clock.jsx`, `src/kitchen/WeatherPanel.jsx`, `src/kitchen/ChoreCards.jsx`, `src/kitchen/PhotoPanel.jsx`, `src/kitchen/ExitDialog.jsx`, `src/kitchen/kitchen.css`, `src/kitchen/kitchen.test.jsx`
- Modify: `src/App.jsx`, `src/api/index.js`, `src/i18n/en.js`, `src/i18n/es.js`, `e2e/smoke.spec.js`

**Interfaces:**
- Consumes: Task 4 `fetchForecast`, `weatherIcon`. Task 5 all exports. Task 2 `removeKitchen`. Task 3 tables.
- Produces:
  - api additions:
    - `listKitchenPhotos(): Promise<Array<{id, created_at, url}>>`: approved, not hidden, with a signed URL valid for 3600 s from bucket `family-photos`.
    - `familyPhotoUrl(path): Promise<string>`.
    - `subscribeFamily` also listens to `family_photos`.
  - Route `/kitchen` behind `<Guard role="kitchen">`. `Home` sends `role === 'kitchen'` to `/kitchen`. Kid and parent routes stay as they are, so the kitchen account is bounced from them by the existing `Guard`.

- [ ] **Step 1: Write failing tests in `kitchen.test.jsx`** (api mocked, `vi.useFakeTimers`)
  - `shows time and full date in the family time zone`
  - `shows today's and tomorrow's weather`, and `shows the set-location hint when the family has none`
  - `renders a card per kid with X of Y done and a Shared card`, and `a done shared chore shows 'done by <name>'`, and `excused rows are greyed`
  - `updates a row when a realtime change arrives`: the `subscribeFamily` callback triggers a re-fetch.
  - `rolls over to the new day at local midnight`: advancing timers past midnight calls `listInstances` with the new date.
  - `keeps last data and shows offline when a fetch fails`: the second `listInstances` rejects, the cards are unchanged, and `role="status"` shows the offline text.
  - `keeps the last forecast with 'updated N ago' when weather fails`
  - `rotates photos every 20 seconds`, `shows the empty state with no photos`, `skips a photo that fails to load` (an `error` event on the img advances to the next).
  - `night mode dims and pauses photos between 22:00 and 06:00`
  - `exit asks for parent credentials, signs in, removes the kitchen account and goes to /parent`: `signInParent` then `removeKitchen` are called in that order. A wrong password shows the `invalid_login` message and stays in kitchen mode.

  In `src/App.test.jsx`: `a kitchen session lands on /kitchen and cannot open /parent`.

- [ ] **Step 2: Run and confirm failure**

  Run: `npx vitest run src/kitchen src/App.test.jsx`
  Expected: FAIL.

- [ ] **Step 3: Implement the components**

  - `KitchenScreen` owns the data and timers: instances and members load on mount and every 5 min, re-fetch at `msUntilLocalTime(tz, 0)`, and re-fetch on realtime. Weather loads every 30 min, photos every 15 min. It calls `window.location.reload()` at 03:00, and also on reconnect via `online` if a fetch failed.
  - Request `navigator.wakeLock.request('screen')` when available, re-request on `visibilitychange`, and ignore errors.
  - Layout follows the spec sketch, with the photo panel using `object-fit: contain` on a blurred copy of the same image.
  - Only the language toggle and the small Exit link take input.

- [ ] **Step 4: Add the Playwright smoke check**

  In `e2e/smoke.spec.js`, `#/kitchen` without a session redirects to the welcome screen, which proves the route exists and is guarded.

- [ ] **Step 5: Run everything**

  Run: `npm test && npm run build && npx playwright test e2e/smoke.spec.js`
  Expected: PASS, build succeeds.

- [ ] **Step 6: Commit**

  `git add src/kitchen e2e/smoke.spec.js && git commit -am "Add kitchen screen"`

### Task 7: Kitchen setup in Family Settings

**Files:**
- Create: `src/parent/KitchenSetup.jsx`
- Modify: `src/parent/FamilySettings.jsx`, `src/parent/manage.test.jsx`, i18n files

**Interfaces:**
- Consumes: Task 2 `createKitchen`, `removeKitchen`, `getKitchenStatus`, `signInKitchen`. `useAuth().refresh`.

- [ ] **Step 1: Write failing tests in `manage.test.jsx`**
  - `shows 'not set up' with a Set up button when there is no kitchen account`
  - `set up confirms, creates the account, signs in as kitchen and refreshes`: `createKitchen` → `signInKitchen(email, password)` → `refresh`, in that order, after a confirm step explaining "This device becomes the kitchen screen".
  - `shows 'set up on <date>' and Remove when one exists`, and `remove calls removeKitchen after confirm`.

- [ ] **Step 2: Run and confirm failure**

  Run: `npx vitest run src/parent/manage.test.jsx`
  Expected: FAIL.

- [ ] **Step 3: Implement `KitchenSetup.jsx` and render it in `FamilySettings`**

  The credentials stay in a local variable only, never in state that persists, and never in `localStorage`.

- [ ] **Step 4: Run and confirm pass**

  Run: `npm test`
  Expected: PASS.

- [ ] **Step 5: Commit**

  `git commit -am "Add kitchen screen setup for parents"`, after adding the new file.

### Task 8: Parent photo screens and approvals

**Files:**
- Create: `src/parent/KitchenPhotos.jsx`, `src/lib/photos.js`, `src/lib/photos.test.js`
- Modify: `src/parent/ParentApp.jsx` (route `photos`, a "Kitchen photos" link card in the settings stack, badge count adds pending photos), `src/parent/Approvals.jsx` (a "Kitchen photos" section), `src/api/index.js`, `src/parent/approvals.test.jsx`, `src/parent/manage.test.jsx`, i18n files

**Interfaces:**
- Consumes: Task 3 RPCs.
- Produces:
  - api:
    - `uploadFamilyPhoto(blob: Blob, me): Promise<string>`: uploads to `family-photos/{family_id}/{user_id}/{uuid}.jpg` and returns the path. Throws `upload_failed`.
    - `addPhotoRow(path)`, `sharePhotoRow(path)`: the `add_photo` / `share_photo` RPCs.
    - `addPhotos(files: File[], me): Promise<Array<{file, error?}>>`: calls `prepareAndSend(file, me, 'add')` for each file in sequence and reports per-file errors.
    - `listFamilyPhotos(): Promise<Array<{id, status, hidden, uploaded_by, created_at, url}>>`
    - `listPendingPhotos(): Promise<...>`
    - `decidePhoto(id, approve)`, `setPhotoHidden(id, hidden)`
    - `deletePhoto(id): Promise<void>`: RPC then storage remove.
  - `src/lib/photos.js`: `prepareAndSend(file: File, me, kind: 'add' | 'share'): Promise<string>`, shared with Task 9. It calls `compressImage(file, 1600, 0.75)`, then `api.uploadFamilyPhoto`, then `api.addPhotoRow` or `api.sharePhotoRow`, and returns the new photo id. Unit test in `src/lib/photos.test.js`: `compresses at 1600/0.75, uploads, then calls the matching RPC`, and `does not call the RPC when the upload fails`.

- [ ] **Step 1: Write failing tests**
  - In `approvals.test.jsx`:
    - `lists kids' pending photos with approve and decline`
    - `approving calls decidePhoto(id, true) and removes it from the list`
  - In `manage.test.jsx`:
    - `kitchen photos grid shows who shared each photo`
    - `hide toggles setPhotoHidden`
    - `delete confirms then calls deletePhoto`
    - `adding three files calls addPhotos with all three`
  - A ParentApp badge test: `pending photos count toward the Approvals badge`.

- [ ] **Step 2: Run and confirm failure**

  Run: `npx vitest run src/parent`
  Expected: FAIL.

- [ ] **Step 3: Implement**

  `<input type="file" accept="image/*" multiple>` shows per-file progress and an error message per failed file without stopping the rest.

- [ ] **Step 4: Run and confirm pass**

  Run: `npm test`
  Expected: PASS.

- [ ] **Step 5: Commit**

  `git commit -am "Add kitchen photos for parents"`, after adding the new files.

### Task 9: Kid photo sharing

**Files:**
- Create: `src/kid/SharePhotos.jsx`
- Modify: `src/kid/KidApp.jsx` (a 4th tab `{ to: '/kid/photos', label: t('nav.photos'), icon: '📷' }` and its route), `src/api/index.js` (`sharePhoto(file, me)`, `listMyPhotos()`), `src/kid/kid.test.jsx`, i18n files

**Interfaces:**
- Consumes: Task 8 `prepareAndSend(file, me, 'share')`, `deletePhoto`. `sharePhoto(file, me)` is a thin api-level alias the screen calls.

- [ ] **Step 1: Write failing tests in `kid.test.jsx`**
  - `choosing a photo shows a preview and Share sends it`: `sharePhoto` is called with the file.
  - `my photos show Waiting, On the kitchen screen, and Not approved labels`
  - `a waiting photo can be deleted, and an approved one cannot`
  - `an upload failure shows the friendly upload_failed message`

- [ ] **Step 2: Run and confirm failure**

  Run: `npx vitest run src/kid`
  Expected: FAIL.

- [ ] **Step 3: Implement `SharePhotos.jsx` and the tab**

  The input is `accept="image/*"` without forcing the camera, so the gallery and camera both work.

- [ ] **Step 4: Run all checks**

  Run: `npm test && npm run build`
  Expected: PASS.

- [ ] **Step 5: Commit**

  `git commit -am "Let kids share photos to the kitchen screen"`, after adding the new file.

### Task 10: Docs and release checklist

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update the README**

  - Add the kitchen screen and photos to the intro.
  - Add `create-kitchen remove-kitchen` to the functions deploy command.
  - Add a "Kitchen screen setup" section. On the tablet: open the app, sign in as a parent, go to Family → Set up kitchen screen, add it to the home screen, then turn on Guided Access (iPad) or Fully Kiosk Browser (Android) with the screen kept awake. Then set Weather location to Stockton.
  - Note that `0092_photo_schedules.sql` needs `npx supabase db push`.

- [ ] **Step 2: Run the full suite one last time**

  Run: `npm test && npm run test:db && npm run test:fn && npm run check:fn && npm run build`
  Expected: all PASS.

- [ ] **Step 3: Commit**

  `git commit -am "Document the kitchen screen"`
