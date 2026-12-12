// Pure display logic for the kitchen screen. No React, no Supabase.
import { localToday } from './time.js'

const STATE_ORDER = { todo: 0, waiting: 1, done: 2, excused: 3 }

/** 'done' | 'waiting' | 'todo' | 'excused'. A 'missed' row cannot occur for today; if one does, show it as to-do. */
export function rowState(instance) {
  switch (instance.status) {
    case 'approved': return 'done'
    case 'pending': return 'waiting'
    case 'excused': return 'excused'
    default: return 'todo'
  }
}

function sortRows(rows) {
  return [...rows].sort((a, b) =>
    STATE_ORDER[rowState(a)] - STATE_ORDER[rowState(b)]
    || (a.time_of_day ?? '99').localeCompare(b.time_of_day ?? '99')
    || a.title.localeCompare(b.title))
}

function card(rows) {
  const sorted = sortRows(rows)
  return {
    rows: sorted,
    done: sorted.filter((r) => rowState(r) === 'done').length,
    total: sorted.filter((r) => rowState(r) !== 'excused').length,
  }
}

/** Today's chores per kid (single assignee) plus a shared group (more than one assignee), or null if none. */
export function groupForKitchen(instances, members, today) {
  const todays = (instances ?? []).filter((i) => i.window_start <= today && today <= i.day)
  const kids = members
    .filter((m) => m.role === 'kid')
    .sort((a, b) => a.display_name.localeCompare(b.display_name))
    .map((kid) => ({ kid, ...card(todays.filter((i) => i.assignees.length === 1 && i.assignees[0] === kid.user_id)) }))
  const sharedRows = todays.filter((i) => i.assignees.length > 1)
  return { kids, shared: sharedRows.length ? card(sharedRows) : null }
}

function localParts(timezone, instant) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(instant).map((x) => [x.type, Number(x.value)]),
  )
  return p
}

/** True from 22:00 to 05:59 family time. */
export function isNight(timezone, now = new Date()) {
  const h = localParts(timezone, now).hour
  return h >= 22 || h < 6
}

// UTC offset (ms) of the timezone at an instant.
function offsetAt(timezone, instant) {
  const p = localParts(timezone, instant)
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUTC - Math.floor(instant.getTime() / 1000) * 1000
}

// The instant at which the wall clock in `timezone` reads y-m-d hour:00:00.
function instantAtLocal(timezone, y, m, d, hour) {
  const wall = Date.UTC(y, m - 1, d, hour)
  let t = wall - offsetAt(timezone, new Date(wall))
  t = wall - offsetAt(timezone, new Date(t)) // re-evaluate once near a DST change
  return t
}

/** Milliseconds until the next time the family-local clock reads `hour`:00 (strictly in the future). */
export function msUntilLocalTime(timezone, hour, now = new Date()) {
  const [y, m, d] = localToday(timezone, now).split('-').map(Number)
  let target = instantAtLocal(timezone, y, m, d, hour)
  if (target <= now.getTime()) {
    const next = new Date(Date.UTC(y, m - 1, d + 1))
    target = instantAtLocal(timezone, next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), hour)
  }
  return target - now.getTime()
}

/** The 10 newest photos first (newest to oldest), then the rest shuffled (Fisher-Yates with `random`). */
export function photoOrder(photos, random = Math.random) {
  const byNewest = [...photos].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const rest = byNewest.slice(10)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return [...byNewest.slice(0, 10), ...rest]
}
