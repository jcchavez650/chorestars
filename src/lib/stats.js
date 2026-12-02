import { addDays, weekStart } from './time.js'

// Instance shape: { day, status, claimed_by, recurring, assignees: string[], chore_id, title }

const isOwn = (inst, kid) => inst.assignees.includes(kid) && !(inst.claimed_by && inst.claimed_by !== kid)

/** 'done' | 'missed' | 'skip' — skip covers excused, pending, open, sibling-claimed, not assigned. */
export function outcomeFor(inst, kid) {
  if (inst.status === 'approved') return inst.claimed_by === kid ? 'done' : 'skip'
  if (inst.status === 'missed') return inst.assignees.includes(kid) ? 'missed' : 'skip'
  return 'skip'
}

const inRange = (day, from, to) => day >= from && day <= to

function tally(instances, kid, from, to) {
  let done = 0
  let missed = 0
  for (const i of instances) {
    if (!inRange(i.day, from, to)) continue
    const o = outcomeFor(i, kid)
    if (o === 'done') done++
    else if (o === 'missed') missed++
  }
  return { done, missed }
}

export function completionRate(instances, kid, from, to) {
  const { done, missed } = tally(instances, kid, from, to)
  return done + missed === 0 ? null : done / (done + missed)
}

/**
 * Consecutive days (back from today) where all of the kid's recurring chores were approved.
 * Days with nothing countable (no chores, only excused/sibling-claimed) are skipped; days with
 * a pending chore wait for the parent; today with an open chore isn't over yet.
 */
export function streak(instances, kid, today) {
  const byDay = new Map()
  let earliest = today
  for (const i of instances) {
    if (!i.recurring || !isOwn(i, kid) || i.day > today) continue
    if (!byDay.has(i.day)) byDay.set(i.day, [])
    byDay.get(i.day).push(i)
    if (i.day < earliest) earliest = i.day
  }
  let count = 0
  for (let day = today; day >= earliest; day = addDays(day, -1)) {
    const list = byDay.get(day) ?? []
    if (list.length === 0) continue
    if (list.some((i) => i.status === 'missed' || (i.status === 'open' && day < today))) break
    if (list.some((i) => i.status === 'pending' || i.status === 'open')) continue
    if (list.some((i) => outcomeFor(i, kid) === 'done')) count++
  }
  return count
}

export function mostMissed(instances, kid, from, to) {
  const byChore = new Map()
  for (const i of instances) {
    if (!inRange(i.day, from, to)) continue
    const o = outcomeFor(i, kid)
    if (o === 'skip') continue
    const row = byChore.get(i.chore_id) ?? { title: i.title, title_es: i.title_es, missed: 0, total: 0 }
    row.total++
    if (o === 'missed') row.missed++
    byChore.set(i.chore_id, row)
  }
  return [...byChore.values()]
    .filter((r) => r.missed > 0)
    .sort((a, b) => b.missed - a.missed || b.total - a.total)
    .slice(0, 3)
}

export function rejectedCount(submissions, kid, from, to) {
  return submissions.filter((s) => s.kid_id === kid && s.status === 'rejected' && inRange(s.created_at.slice(0, 10), from, to)).length
}

export function weeklyTrend(instances, kidIds, today, weeks = 8) {
  const last = weekStart(today)
  const out = []
  for (let w = weeks - 1; w >= 0; w--) {
    const from = addDays(last, -7 * w)
    const to = addDays(from, 6)
    const row = { week: from }
    for (const k of kidIds) row[k] = completionRate(instances, k, from, to)
    out.push(row)
  }
  return out
}
