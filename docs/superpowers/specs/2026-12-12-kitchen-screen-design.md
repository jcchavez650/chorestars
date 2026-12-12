# Kitchen Screen + Family Photos — Design

Date: 2026-12-12
Status: Approved in conversation by the owner (JC); builder check done; awaiting owner review of this write-up

## Intent

A family dashboard for an always-on screen in the kitchen. At a glance, anyone
walking by sees the time, today's date, the weather for today and tomorrow, what
chores each kid still has today, and a rotating set of family photos.

It's built as a new page inside ChoreStars rather than a separate app. The
chores already live there, and the app is already an installable PWA hosted on
GitHub Pages with Supabase behind it, so nothing new has to be hosted or kept
running at home. The kitchen device just opens the page full-screen.

Photos are new: parents and kids can share photos from their phones to the
kitchen screen. Kids' photos need a parent's approval first, the same way chore
photos do.

## Goals

- One landscape screen, readable from across the kitchen: big clock, date,
  weather for today and tomorrow, each kid's chores for today, a photo panel.
- Chore status on the screen updates live as kids submit and parents approve.
- Parents and kids can share photos from the app; kids' photos go through
  parent approval.
- The kitchen device can view everything it needs and change nothing.
- No home server, no new hosting, still fits Supabase's free tier.

## Non-goals

- Calendar (dropped by the owner; the screen shows time and date instead).
- Doing chores from the kitchen screen (submitting, approving, checking off).
- Stars balances, rewards or money on the kitchen screen.
- Pulling photos from Google Photos, iCloud or a NAS.
- Video, captions or comments on photos.

## Anti-goals (it fails if…)

- Someone at the kitchen screen can approve chores, spend stars, change settings
  or reach the parent screens.
- A kid's photo appears on the screen before a parent approves it.
- One family's photos or chores are visible to another family, or a kid can see
  a sibling's private data through the new photo features.
- The screen goes blank or stale and nobody notices (it must recover on its own
  after network drops and keep working through the night).
- It needs a server at home or a person to babysit it.

## Constraints

- Lives in the existing `chorestars` repo (React 19 + Vite PWA, `HashRouter`,
  Supabase, deployed by `.github/workflows/deploy.yml` to GitHub Pages under
  `/chorestars/`).
- Follows the existing patterns: all Supabase calls in `src/api/index.js`;
  balance- or status-changing writes go through security-definer RPCs; RLS on
  every table; strings in `src/i18n/en.js` and `es.js`; tests alongside
  (Vitest for UI and logic, `tests/db/` for rules, Deno tests for functions).
- Existing roles are `parent` and `kid` (`members.role` check constraint).
  `my_role()`, `is_parent()`, `my_family()` helpers drive the RLS policies.
- Supabase free tier: 1 GB storage shared with chore proof photos.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| Hosting: Raspberry Pi or PC stick server (Docker + Cloudflare Tunnel) | Runs at home like the owner's other apps | Something at home to keep running, for no gain: the data is already in Supabase and the page is static. |
| Hosting: separate dashboard PWA on Cloudflare Pages + a read-only Supabase feed | Fully separate from ChoreStars | Two apps to maintain, plus a feed to keep in sync with the chore rules. |
| **Chosen: a Kitchen page inside ChoreStars** | Reuses hosting, sign-in, live updates, translations and the chore logic | ChoreStars gets a third role and a few new screens; changes ship with the main app. |

Photo source:

| | Approach | Trade-off |
|---|---|---|
| Google Photos / iCloud shared album | Photos you already have | No dependable way for an app to read albums anymore; breaks without warning. |
| **Chosen: upload from ChoreStars** | Reuses the existing compress-and-upload code and private storage; parents control what shows | Photos have to be added through the app. |

The owner chose the Kitchen page in ChoreStars and uploading photos through
the app, with parents and kids both able to share.

## The kitchen screen

Route: `#/kitchen`, for the new `kitchen` role only. A kitchen sign-in that opens
the app lands here automatically, and it can't reach `/parent` or `/kid`.

```
┌───────────────────────────────┬──────────────┐
│ 11:48 AM   Saturday, Dec 12   │              │
│ Today ☀ 61°/42°  Tmrw 🌧 55°/44°│   [ photo ]  │
├──────────┬──────────┬─────────┤   rotates    │
│ 🧒 Kid 1 │ 👧 Kid 2 │ 🤝 Shared│   every 20s  │
│ ✅ Bed   │ ⬜ Dog   │ ⬜ Dishes│              │
│ ⏳ Trash │ ✅ Home- │         │              │
│ ⬜ Room  │   work   │         │              │
│ 1 of 3   │ 1 of 2   │         │              │
└──────────┴──────────┴─────────┴──────────────┘
```

- **Clock and date:** large time (12-hour, family time zone) and the full date,
  updating each minute. Uses the family's `timezone`.
- **Weather:** today and tomorrow, each with an icon, high/low in °F, a short
  description and chance of rain. From Open-Meteo's forecast API (free, no key),
  refreshed every 30 minutes. If it fails, the last good forecast stays up with a
  small "updated 2h ago" note.
- **Weather location:** families have no location today. Family Settings gets a
  "Weather location" field (city search with Open-Meteo's geocoding API), saved
  as name, latitude and longitude on `families`. The owner's family is set to
  Stockton, CA. If none is set, the weather area says "Set a weather location in
  Family Settings."
- **Chores:** one card per kid (avatar + display name), plus a **Shared** card
  for chores with more than one assignee. This matches how the parent's day view
  (`DayChores.jsx`) groups them. Each row shows the emoji, the title in the
  screen's language, and a status:
  - ✅ approved (for shared chores, "done by <name>")
  - ⏳ waiting for a parent (pending)
  - ⬜ to do (open)
  - Excused rows are shown greyed out. Missed doesn't occur for today.
  
  Each kid's card ends with "X of Y done", where Y leaves out excused rows.
  *Builder's call:* a kid's count covers only that kid's own (single-assignee)
  chores. The Shared card has its own "X of Y done", so claiming a shared chore
  doesn't change a kid's count.
  "Today" means instances whose window covers today's date (same rule as
  `DayChores`: `window_start <= today <= day`), so one-time chores still in their
  window are included. The cards subscribe to realtime changes on
  `chore_instances` (the existing `subscribe` helper) and also re-fetch every 5
  minutes and at midnight in the family's time zone.
- **Photos:** a panel on the right showing approved, non-hidden family photos,
  changing every 20 seconds with a crossfade. Order: the 10 newest first, then
  the rest shuffled; the list refreshes every 60 seconds (realtime-triggered reloads are debounced by 1.5 s) and immediately when a
  photo is added or removed (realtime). With no photos yet, the panel shows a
  friendly empty state ("Share photos from the ChoreStars app").
- **Night mode:** from 10pm to 6am family time, the screen dims (dark
  background, low-contrast text), photos pause, and only the clock, date and
  chore cards stay up.
- **Language:** the kitchen sign-in has its own `members.language` (set to the
  language of the parent who set it up), with the existing language toggle in a
  corner.
- **Resilience:** keeps working through network drops (shows the last known
  data with a small offline indicator), reloads itself once a day at 3am to pick
  up new versions of the app, and keeps the session signed in indefinitely
  (Supabase refresh tokens).
- **No actions:** nothing on the screen is tappable except the language toggle.

## The kitchen sign-in (new `kitchen` role)

- `members.role` allows `'parent' | 'kid' | 'kitchen'`. One kitchen sign-in per
  family is enough; setting up again replaces it (the old one stops working).
- **Setup flow:** on the kitchen device, a parent signs in and taps **Family →
  Set up kitchen screen**. A new Edge Function `create-kitchen` (parent JWT
  required, like `create-kid`) creates an auth user with a synthetic email
  (`kitchen-<family>@kitchen.chorestars.invalid`) and a long random password,
  adds the `kitchen` member, and returns the credentials only to that request.
  The app then signs the parent out and signs in as the kitchen account on that
  device, and lands on `#/kitchen`. The password is never shown or stored
  anywhere else.
- **Remove:** Family settings shows "Kitchen screen: set up on <date>" with a
  **Remove** button that deletes the kitchen account (signs that device out).
- **Leaving kitchen mode:** a small "Exit" link in the corner of the kitchen
  screen asks for a parent's email and password, then signs in as that parent.
  It doesn't just sign out, so a kid can't drop the screen to the welcome page.
  *Builder's call:* because the kitchen password is never stored, Exit also
  deletes the kitchen account (the same as Remove), so no unused account is
  left behind. Going back to kitchen mode means tapping **Set up kitchen
  screen** again on that device, which takes one tap while a parent is signed
  in.
- **What it can read** (new RLS policies, read-only):
  - `families` (own), `members` (own family: names and avatars for the cards)
  - `chore_instances` for its family (all kids)
  - `chore_assignees` / `chores` for its family (to tell shared from personal)
  - `family_photos` rows that are approved and not hidden, and those images
- **What it can't do:** no insert, update or delete on any table; no RPCs
  except `set_my_language`; existing RPCs that call `require_parent()` or check
  `my_role() = 'kid'` already reject it. Database tests prove this.

## Family photos

### Data

New table `family_photos`:

| column | notes |
|---|---|
| `id` uuid pk | |
| `family_id` uuid → families | |
| `uploaded_by` uuid → members | parent or kid |
| `photo_path` text | `family-photos/{family_id}/{uploader_id}/{uuid}.jpg` |
| `status` text | `pending` / `approved` / `declined` |
| `hidden` bool default false | parent can hide an approved photo from the screen |
| `decided_by`, `decided_at` | |
| `created_at` | |

New private storage bucket `family-photos`, same folder pattern as `proofs`.

### Rules

- **Kids:** upload into their own folder and create a row through RPC
  `share_photo(path)`, which inserts with `status = 'pending'`. They can see
  their own photos and their status, and nothing else in the table. They can
  delete their own photo while it's still pending.
- **Parents:** `add_photo(path)` inserts as `approved` right away.
  `decide_photo(id, approve)` approves or declines kids' photos.
  `set_photo_hidden(id, hidden)` and delete (row + file) for any family photo.
  They can see all of the family's photos.
- **Kitchen:** reads approved, non-hidden photos only (rows and files).
- **Retention:** kept until a parent deletes it. Declined photos are deleted
  (row and file) after 7 days by the existing nightly cleanup job, which
  `purge-photos` is extended to cover.
- **Size:** compressed on the phone with the existing `compressImage`, at 1600px
  on the long side, JPEG quality 0.75 (≈250–400 KB). That's a few thousand photos
  before the free tier's 1 GB fills up, alongside chore proofs, which are purged
  after 30 days.

### Screens

- **Kid app:** a "Share a photo" button (a new tab or a button on Kid Home,
  builder's call based on the current tab bar) → choose or take a photo →
  preview → Share. Below it, "My shared photos" with Waiting / On the kitchen
  screen / Not approved labels.
- **Parent app:**
  - **Approvals inbox** gets a "Kitchen photos" section for kids' pending
    photos (approve / decline), alongside chore photos and redemptions, and it
    counts toward the Approvals badge.
  - A new **Kitchen photos** screen (under Family): add photos (several at
    once), a grid of all photos with who shared each, hide/unhide and delete.
  - **Family settings:** kitchen screen setup/removal and the weather location.
- **Notifications:** a kid sharing a photo notifies the family's parents through
  the existing push pipeline (a new `photo_pending` event in `push_event` and the
  `send-push` triggers). A parent's decision notifies the kid
  (`photo_decided`), matching how chore photos work.

## Testing

- **Database (`tests/db/`):** the kitchen role can read today's chores for every
  kid in its family and approved photos, and can't read another family's data,
  pending or hidden photos, star ledger, redemptions, payouts or submissions; it
  can't write anything or call parent RPCs. Kids can't see siblings' photos or
  approve their own. A kid's photo is `pending` until a parent approves it.
- **Edge Functions:** `create-kitchen` rejects non-parents, replaces an existing
  kitchen account, and never returns credentials to anyone but the caller.
- **UI (Vitest):** kitchen grouping (per kid + Shared, counts excluding excused),
  status icons, night mode window, weather rendering and its stale fallback,
  photo rotation order, routing (kitchen role can only reach `#/kitchen`).
- **Browser (Playwright smoke):** `#/kitchen` renders for a kitchen session.

## Setup the owner will need to do

- After deploy, on the kitchen tablet: open the app, sign in as a parent, tap
  **Set up kitchen screen**, add it to the home screen, then turn on kiosk mode
  (Guided Access on iPad, or Fully Kiosk Browser on Android) and keep-awake.
- Set the weather location to Stockton in Family settings.
- Database changes are applied with `npx supabase db push`, and the new function
  with `npx supabase functions deploy create-kitchen` (and redeploy
  `purge-photos` and `send-push`).

## Left to the builder

- Exact column names, indexes, migration split and RPC names beyond those above.
- Weather icon mapping from Open-Meteo weather codes.
- Visual details of the kitchen layout within the sketch (sizes, colors, fonts),
  using the app's existing look, scaled up for distance.
- Where "Share a photo" sits in the kid app.
- How the kitchen page keeps the screen awake where the browser allows it
  (Screen Wake Lock API), in addition to the device's own setting.
