# Chore Tracker (working name: ChoreStars) — Design

Date: 2026-11-30
Status: Awaiting owner approval

## Intent

A family chore-and-reward app, in the same genre as kids' chore trackers on the
app stores (inspired by one the owner saw on Google Play), but our own product:
own name, own look, no borrowed branding or art.

Kids do chores, prove each one with a photo from their own phone, and a parent
approves it. Approved chores earn stars. Stars buy rewards the parent sets up, or
cash out for money at a parent-set rate. Parents get a dashboard showing how
well each kid is keeping up.

Who it's for: the owner's own family first. Later, other relatives' families
may join, so the app is built as **multi-family from day one** even though only
one family uses it at first.

## Goals

- Each kid uses the app on their own phone and sees their own chores.
- Photo proof for every chore submission; parent approves or rejects.
- Stars and money balances that everyone trusts (full history, nothing silent).
- A parent dashboard that shows completion, streaks, and trouble spots at a glance.
- Works on both iPhone and Android, installed to the home screen.
- Cheap to run: fits in Supabase's free tier for one or a few families.

## Non-goals (for now)

- Publishing on the Google Play / Apple App Store (possible later, see "Future").
- Moving real money. The app tracks money owed; parents pay outside the app and
  mark it paid.
- Splitting a shared chore's stars between kids.
- Social features between families (leaderboards, chat).

## Anti-goals (it fails if…)

- One kid can see or change another kid's chores or balance, or one family can
  see another family's data.
- Stars or money change without a record of who did it and why.
- Parents have to babysit a server.
- The kid flow takes more than a few taps: open → tap chore → take photo → done.

## Constraints

- Lives in the `JC-Home` repo as a new top-level folder: `chore-tracker/`.
- Backend: Supabase (Postgres, Auth, Storage, Realtime, Edge Functions).
- Front end: installable web app (PWA). It is static, so it can be hosted on
  GitHub Pages like `kitoz-burger/` is today.
- Kids may not have email addresses.
- Each kid has their own phone (confirmed by the owner). No profile switching
  on a shared device.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | PWA + our own Node/Flask server (like `parts-tracking`, `trip-planner`) | Full control, but we'd host and maintain auth, photo storage, backups, and security ourselves. |
| **B (chosen)** | **PWA + Supabase** | Least to build and nothing to maintain. Row-level security gives us "a family sees only its data" and "a kid sees only their own" for free, and realtime makes approvals appear live. Cost: dependence on a hosted service. |
| C | Native app (React Native/Expo) + Supabase | Most polished, store-ready. Much slower to build, needs developer accounts, and store review on every update. Overkill while it's family-only. |

The owner chose **B**. If a Play Store release is wanted later, the Supabase
backend carries over to C and only the screens are rebuilt.

## Users and roles

- **Family:** the unit everything belongs to. One family per household.
- **Parent:** full control of their family. A family can have more than one
  parent; any parent can approve.
- **Kid:** sees and acts on only their own chores, their own shared chores,
  rewards, and their own history.

### Logins *(builder's call, noted as such)*

- Parents sign up with email + password (or email magic link).
- Kids don't need email. A parent creates each kid's account with a
  **username + PIN/password** from the parent screen. Under the hood this is a
  Supabase auth user with a synthetic internal email, created through an Edge
  Function using the service key. A parent can reset a kid's PIN.
- Joining an existing family (a second parent, or a relative later): the parent
  generates an **invite link/code**.
- **Creating a new family is not open to the public** *(our call)*: it needs a
  family-creation code that only the owner hands out (stored in a config table
  the owner controls). This keeps strangers who find the URL from using up the
  free tier. Relatives' families get a code from the owner.

## Chores

- Each chore has: title, icon/emoji, star value, optional time of day,
  assignees (one kid or several), and a repeat rule.
- **Repeat rules:** every day; certain days of the week; one-time with a due date.
- **Personal chore:** one assignee. Shows only for that kid.
- **Shared chore:** several assignees. **First kid to submit a photo claims it**
  for that day, and it shows as "taken by Maya" for the others. If the parent
  rejects it, it reopens for all assignees. (Our call. Stars are not split.)
- Each day's occurrence of a chore is its own record ("chore instance"), so
  history and stats are exact even if the chore is later edited or deleted.
- **One-time chores** *(our call)* are a single instance that shows from the day
  it's created until its due date. The kid can do it any day in that window; it
  becomes `missed` only after the due date passes.
- Kids submit only for **today** (plus one-time chores still in their window).
  Past days in the week strip are read-only.

### Chore instance states

```
open ──(kid submits photo)──► pending ──(parent approves)──► approved  (+stars)
  ▲                               │
  └──────(parent rejects + note)──┘ (rejected submission kept in history)

open ──(due day passes, nothing submitted)──► missed

Parent overrides: open/missed/pending ──► approved (mark done)
                  open/missed ──► excused
                  approved ──► open or missed (undo, stars reversed)
```

### Parent overrides (confirmed by the owner: all three)

Every override is logged with which parent did it, when, and an optional note.

- **Mark done:** a parent marks an `open`, `missed`, or `pending` instance
  `approved` without a photo. Stars are added through the ledger as usual. For a
  shared chore, the parent picks which kid gets credit.
- **Excuse:** a parent marks an `open` or `missed` instance `excused` (sick,
  away). It counts as neither done nor missed: it's left out of completion rate,
  most-missed, and streaks (the day is judged on the remaining chores).
- **Undo approval:** a parent moves an `approved` instance back to `open` (or to
  `missed` if its day has passed). A reversing ledger entry takes the stars back.
  *Our call:* if that would push the kid's balance below zero, the balance is
  allowed to go negative and shows in red, rather than blocking the undo.

- A kid can resubmit a rejected chore until the end of its due day. *(Our call.)*
- A chore still `pending` when its day ends is **not** counted as missed. It
  waits for the parent.
- Days are calculated in the **family's time zone** (stored on the family).

## Photo proof

- Taken with the phone camera from the app (file input with camera capture).
  Choosing from the gallery is also allowed. *(Our call: simpler, and kids
  on older phones need it.)*
- Images are resized and compressed on the phone before upload (about 1280px,
  JPEG) to keep storage small.
- Stored in a private Supabase Storage bucket; access limited to that family's
  parents and the kid who submitted.
- **Photos are deleted 30 days after the chore is decided** (scheduled job). The
  history record stays; only the image goes away.

## Stars, rewards, and money

- Stars are kept in a **ledger**. Every change is a row: +stars for an
  approved chore, −stars for a redeemed reward or cash-out, ± for a parent's
  manual adjustment (with a required note). The balance is the sum of the
  ledger. Nothing edits a balance directly.
- **Rewards:** parent-defined list (title, emoji, star price, active/inactive).
- **Cash-out:** a kid can request to turn stars into money at the family's rate
  (example: 10 stars = $1, set by the parent).
- **Redemptions (rewards and cash-outs) are requests.** The parent approves or
  declines. Stars are deducted only on approval. A kid can't request more than
  their balance, minus stars already tied up in pending requests.
- **Money owed:** approved cash-outs add to "owed to Maya." The parent pays
  outside the app (cash, Venmo, etc.) and taps **Mark paid**, which is logged.

## Screens

### Kid (phone)

```
 Maya                        ⭐ 42
 Sun Mon Tue [Wed] Thu Fri Sat
 ┌─────────────────────────────┐
 │ 🪥 Brush teeth        1⭐  ✓│ approved
 │ 🛏 Make bed           1⭐  ⏳│ waiting on parent
 │ 🍽 Wash dishes (shared) 2⭐ 📷│ tap to submit
 └─────────────────────────────┘
   [ Chores ]  [ Rewards ]  [ History ]
```

- **Chores:** a week strip plus today's list. Tap → camera → submit. Rejected
  chores show the parent's note.
- **Rewards:** list with prices, a "Cash out" option, and pending requests.
- **History:** stars earned and spent, money owed and paid.

### Parent

- **Approvals inbox:** chore photos to approve/reject (with note), reward and
  cash-out requests, and money owed with "Mark paid." Updates live.
- **Dashboard:** see below.
- **Manage:** chores, rewards, kids (create, reset PIN), family settings
  (time zone, money rate), invite another parent.

### Dashboard

```
 This week            Maya    Leo
 Completed            92%     71%  ▼
 Streak               6 days  1 day
 Rejected photos      0       3
 Owed                 $4.50   $2.00
 Most missed: Leo – Make bed (4/7)
 [ weekly trend chart ............ ]
```

- **Completion rate** per kid, this week and this month: approved ÷ (approved +
  missed). Pending chores are not counted yet.
- **Streak:** consecutive days where all of a kid's recurring chores for that day
  (every-day and certain-weekday chores) were approved. *Our calls:* a day with
  no recurring chores is skipped (neither breaks nor extends it); a day with
  pending chores doesn't count until they're decided; a shared chore a sibling
  claimed doesn't break it; one-time chores don't affect streaks.
- **Weekly trend chart** of completion per kid.
- **Most-missed chores** per kid.
- **Rejected photos** count per kid.
- **Stars and money:** earned, spent, and currently owed.
- Shared chores count toward the kid who claimed them. For the others, a
  claimed shared chore is neither done nor missed.

## Notifications

- v1 has in-app live updates (Supabase Realtime) and a badge count on the
  Approvals tab.
- Web push notifications ("Maya sent a photo," "Your chore was approved") are
  the **last milestone of v1**: a service worker plus an Edge Function that
  sends on status changes. On iPhone this works only once the app is added to
  the home screen (iOS 16.4+). The UI should prompt for that.

## Technical shape *(builder's calls unless noted)*

- **Front end:** React + Vite (same as `trip-planner/client`), PWA manifest +
  service worker, mobile-first CSS. Our own visual identity: bright, friendly,
  big tap targets, not NeatKid's green look.
- **Backend:** Supabase.
  - Tables (approx.): `families`, `members` (user ↔ family, role, display
    name, avatar), `chores`, `chore_assignees`, `chore_instances`,
    `submissions` (photo path, status, note), `rewards`, `redemptions`,
    `star_ledger`, `payouts`, `invites`.
  - **Row-level security on every table**, keyed on family membership and role.
    State changes that touch balances (approve chore, approve redemption, mark
    paid) go through Postgres functions (RPC) so the ledger and status always
    change together.
  - **Generating chore instances:** a scheduled job (pg_cron) creates each
    day's instances and marks yesterday's unsubmitted ones `missed`. The
    client can also create today's instances on demand if the job hasn't run.
  - Scheduled photo cleanup (30 days).
  - Edge Functions: create kid account, reset kid PIN, send push.
- **Hosting** *(our call)*: GitHub Pages, at the subpath `/chore-tracker/`. The
  repo has only one Pages site and `deploy-kitoz-pages.yml` currently publishes
  `kitoz-burger/` as the whole site, so that workflow is changed into one
  combined deploy: `kitoz-burger/` stays at the site root (its URL doesn't
  change) and the chore tracker's build goes in `/chore-tracker/`. Vite base
  path, manifest scope/start URL, service worker scope, and Supabase auth
  redirect URLs all use `/chore-tracker/`. Supabase URL and anon key are
  build-time config, never the service key.
- **Tests:** database tests for RLS (kid can't read a sibling's data; family A
  can't read family B) and for ledger math; unit tests for repeat rules and
  dashboard stats; a Playwright run of the core flow (kid submits → parent
  approves → stars appear).

## Setup the owner will need to do

- Create a free Supabase project and give the builder the project URL and anon
  key (and the service key, stored as a secret for the Edge Functions only).
- Turn on GitHub Pages for the repo if it isn't already.

## Future (not in v1)

- Play Store / App Store release via React Native (reusing the backend).
- Splitting shared-chore stars.
- Recurring allowance, savings goals.

## Left to the builder

- App name and visual design (working name "ChoreStars").
- Exact table columns, indexes, and function names.
- Chart library, state management, routing.
- Image compression details.
