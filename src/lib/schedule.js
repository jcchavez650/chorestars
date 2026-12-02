import { dayOfWeek } from './time.js'

// Mirrors chore_occurs_on() in supabase/migrations/0004_instances.sql, for previewing future days.
export function occursOn(chore, day) {
  if (!chore.active || day < chore.starts_on) return false
  if (chore.repeat === 'daily') return true
  if (chore.repeat === 'weekly') return (chore.weekdays ?? []).includes(dayOfWeek(day))
  return false // one-time chores already exist as real instances spanning their window
}

/** Read-only "coming up" rows for repeating chores on a day that has no real instance for them yet. */
export function previewsFor(chores, instances, day) {
  const existing = new Set(instances.filter((i) => i.day === day).map((i) => i.chore_id))
  return chores
    .filter((c) => occursOn(c, day) && !existing.has(c.id))
    .map((c) => ({
      id: `preview-${c.id}-${day}`, chore_id: c.id, title: c.title, title_es: c.title_es ?? null, emoji: c.emoji, stars: c.stars, time_of_day: c.time_of_day,
      day, window_start: day, status: 'open', claimed_by: null, recurring: true, assignees: c.assignees, preview: true,
    }))
}
