# ⭐ ChoreStars

A family chore-and-reward app. Kids do chores, send a photo as proof from their
own phone, and a parent approves it. Approved chores earn stars. Stars buy rewards
the parents set up, or cash out for money at a rate the parents choose. Parents
get a dashboard showing how each kid is doing.

It installs to the home screen on iPhone and Android (it's a PWA). It runs on
**Supabase** (logins, database, photo storage) and is hosted on this repo's
**GitHub Pages** site at `/chore-tracker/`.

Design: [`docs/superpowers/specs/2026-11-30-chore-tracker-design.md`](../docs/superpowers/specs/2026-11-30-chore-tracker-design.md)

## What's in here

| Path | What it is |
|---|---|
| `src/` | The React app (kid screens in `kid/`, parent screens in `parent/`) |
| `src/api/index.js` | Every call the app makes to Supabase |
| `src/lib/stats.js` | Dashboard math: completion rate, streaks, most missed |
| `supabase/migrations/` | Database tables, safety rules, and all chore/star logic |
| `supabase/functions/` | Server functions: create kid accounts, reset PINs, send notifications, delete old photos |
| `tests/db/` | Database tests (run against a throwaway local Postgres) |
| `e2e/` | Browser tests |

## One-time setup (owner)

1. **Create a Supabase project** at supabase.com (the free plan is enough).
   In *Authentication → Sign In / Providers → Email*, you can turn off "Confirm email"
   if you don't want parents to confirm their address.
2. **Push the database and functions** from this folder:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push
   npx supabase functions deploy create-kid reset-kid-pin purge-photos send-push
   ```
3. **Notification keys.** Generate a key pair with `npx web-push generate-vapid-keys`, then:
   ```bash
   npx supabase secrets set VAPID_PUBLIC_KEY=<public> VAPID_PRIVATE_KEY=<private> VAPID_SUBJECT=mailto:you@example.com
   ```
4. **Let the scheduled jobs call the functions.** In the Supabase SQL editor:
   ```sql
   select vault.create_secret('https://<your-project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<your service role key>', 'service_role_key');
   ```
5. **Make a family code** (needed to start a family; hand one to each family you invite):
   ```sql
   insert into public.family_creation_codes(code) values ('PICK-A-CODE');
   ```
6. **Point the website at Supabase.** In GitHub: *Settings → Secrets and variables → Actions → Variables*, add
   `CHORE_SUPABASE_URL`, `CHORE_SUPABASE_ANON_KEY`, and `CHORE_VAPID_PUBLIC_KEY` (the public key from step 3).
   Make sure *Settings → Pages → Source* is "GitHub Actions".
7. In Supabase *Authentication → URL Configuration*, set the Site URL to
   `https://<your-github-user>.github.io/<repo>/chore-tracker/`.

Once this is merged to `main`, the Pages workflow publishes the app at
`https://<your-github-user>.github.io/<repo>/chore-tracker/`. Kitoz Burger stays at the root.
Until the variables in step 6 exist, the workflow publishes Kitoz Burger only.

## Using it

- **Parent:** open the link → *I'm a parent* → create an account → *Start a new family* with your code.
  Then add kids (each gets a username and a 6+ digit PIN), chores, and rewards.
  Add another parent from *Family → Invite a parent*.
- **Kid:** open the link on their phone → *I'm a kid* → username + PIN. Add it to the home screen.
- On iPhone, notifications only work after the app is added to the Home Screen and opened from there.

## Development

```bash
npm install
cp .env.example .env        # fill in your Supabase URL and anon key
npm run dev                 # http://localhost:5173/chore-tracker/
```

### Tests

```bash
npm test                    # app and logic tests (Vitest)
npm run db:start            # start a throwaway Postgres on port 54329 (needs Postgres 16 installed)
npm run test:db             # database tests: safety rules, chores, stars, overrides, rewards
npm run test:fn             # server function tests (Deno)
npm run check:fn            # type-check the server functions
npx playwright test         # browser smoke tests against the built app
```

The full browser flow (`e2e/core-flow.spec.js`) needs a local Supabase stack:
`npx supabase start`, `npx supabase db reset` (seeds family code `LOCALDEV`),
`npx supabase functions serve`, a build pointed at it, then `E2E_SUPABASE=1 npx playwright test`.
