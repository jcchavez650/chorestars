# ⭐ ChoreStars

A family chore-and-reward app. Kids do chores, send a photo as proof from their
own phone, and a parent approves it. Approved chores earn stars. Stars buy rewards
the parents set up, or cash out for money at a rate the parents choose. Parents
get a dashboard showing how each kid is doing.

It also has a **kitchen screen**: a view-only display for a tablet in the kitchen that shows
the clock, the weather for today and tomorrow, each kid's chores for today, and rotating
family photos. Parents add photos, and kids can share photos too (a parent approves them first).

It installs to the home screen on iPhone and Android (it's a PWA). It runs on
**Supabase** (logins, database, photo storage) and is hosted on **GitHub Pages** at
**https://jcchavez650.github.io/chorestars/**.

Design: [`docs/design.md`](docs/design.md) · Build plan: [`docs/implementation-plan.md`](docs/implementation-plan.md)

## What's in here

| Path | What it is |
|---|---|
| `src/` | The React app (kid screens in `kid/`, parent screens in `parent/`) |
| `src/api/index.js` | Every call the app makes to Supabase |
| `src/kitchen/` | The kitchen screen (`#/kitchen`): clock, weather, chore cards, photo panel, exit dialog |
| `src/lib/stats.js` | Dashboard math: completion rate, streaks, most missed |
| `supabase/migrations/` | Database tables, safety rules, and all chore/star logic |
| `supabase/functions/` | Server functions: create kid accounts, reset PINs, send notifications, delete old photos, set up and remove the kitchen screen |
| `tests/fn/` | Tests for server function helpers (run with `npm test`) |
| `tests/db/` | Database tests (run against a throwaway local Postgres) |
| `e2e/` | Browser tests |

## Setup status

Your Supabase project (`jwjckgwfhpslrhxfrubw`) is already set up:
database tables and rules, the server functions, notification keys, the hourly/nightly jobs,
login settings, and one family code. The website's public Supabase settings are in `.env.production`.

To set up a **different** Supabase project from scratch:

1. `npx supabase link --project-ref <ref>` then `npx supabase db push` (this applies every migration, including the kitchen role, family photos, weather location, and the Supabase-only `0095_photo_schedules.sql`)
2. `npx supabase functions deploy create-kid reset-kid-pin purge-photos send-push create-kitchen remove-kitchen`
3. Notification keys: `npx web-push generate-vapid-keys`, then
   `npx supabase secrets set VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=https://your-site/ CHORESTARS_CRON_SECRET=<long random string>`
4. In the SQL editor, store three Vault secrets for the scheduled jobs:
   ```sql
   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
   select vault.create_secret('<legacy service_role key>', 'service_role_key');
   select vault.create_secret('<same CHORESTARS_CRON_SECRET>', 'cron_secret');
   ```
5. Make a family code: `insert into public.family_creation_codes(code) values ('PICK-A-CODE');`
6. Put the project URL, anon key, and VAPID public key in `.env.production`.
7. In *Authentication → URL Configuration*, set the Site URL to the app's address.

**More family codes** (one per family you invite) — in the Supabase SQL editor:
```sql
insert into public.family_creation_codes(code) values ('ANY-CODE-YOU-LIKE');
```

The app is published by `.github/workflows/deploy.yml` whenever changes reach `main`
(tests run first). One-time: *Settings → Pages → Source: "GitHub Actions"*.

## Using it

- **Parent:** open the link → *I'm a parent* → create an account → *Start a new family* with your code.
  Then add kids (each gets a username and a 6+ digit PIN), chores, and rewards.
  Add another parent from *Family → Invite a parent*.
- **Kid:** open the link on their phone → *I'm a kid* → username + PIN. Add it to the home screen.
- On iPhone, notifications only work after the app is added to the Home Screen and opened from there.

## Kitchen screen setup

1. In *Family* settings, set *Weather location* to Stockton (do this first, or from a parent's phone; the tablet in kitchen mode can't open Family settings).
2. On the tablet, open the app and sign in as a parent.
3. Go to *Family → Set up kitchen screen*. The tablet now shows the kitchen screen.
4. Add it to the home screen.
5. Lock it to the app: on an iPad turn on *Guided Access*; on Android use *Fully Kiosk Browser* with keep-awake turned on.

To leave kitchen mode, tap the small *Exit* link and enter a parent's email and password.
This also removes the kitchen sign-in, so set it up again from *Family* to return.

If you're updating an existing project, do these in order:

1. `npx supabase db push` (migrations `0092`–`0094` and `0095_photo_schedules.sql`)
2. `npx supabase functions deploy create-kitchen remove-kitchen purge-photos send-push`
3. Merge to `main`, which publishes the site (the new site reads database columns that step 1 adds).

## Family photos

- **Parents:** *Family → Kitchen photos* to add photos, hide them, or delete them.
- **Kids:** use the *Photos* tab to share a photo. It waits for a parent to approve it in the *Approvals* tab, then joins the kitchen rotation.

## Development

```bash
npm install
cp .env.example .env        # fill in your Supabase URL and anon key
npm run dev                 # http://localhost:5173/chorestars/
```

### Tests

```bash
npm test                    # app and logic tests (Vitest), including server function helpers in tests/fn/
npm run db:start            # start a throwaway Postgres on port 54329 (needs Postgres 16 installed)
npm run test:db             # database tests: safety rules, chores, stars, overrides, rewards
npm run test:fn             # server function tests (Deno)
npm run check:fn            # type-check the server functions
npx playwright test         # browser smoke tests against the built app
```

The full browser flow (`e2e/core-flow.spec.js`) needs a local Supabase stack:
`npx supabase start`, `npx supabase db reset` (seeds family code `LOCALDEV`),
`npx supabase functions serve`, a build pointed at it, then `E2E_SUPABASE=1 npx playwright test`.
