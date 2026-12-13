// Organize chores for the parent Chores tab: one group per kid (only chores that are theirs alone),
// plus a Shared group (chores with 2+ kids, first photo wins). Each group splits by how often it repeats.

const byTimeThenTitle = (a, b) =>
  (a.time_of_day ?? '99').localeCompare(b.time_of_day ?? '99') || a.title.localeCompare(b.title)

const timesPerWeek = (c) => (c.repeat === 'daily' ? 7 : c.repeat === 'weekly' ? (c.weekdays ?? []).length : 0)

function group(chores) {
  const daily = chores.filter((c) => c.repeat === 'daily').sort(byTimeThenTitle)
  const weekly = chores.filter((c) => c.repeat === 'weekly').sort(byTimeThenTitle)
  const once = chores.filter((c) => c.repeat === 'once').sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '') || byTimeThenTitle(a, b))
  return {
    daily, weekly, once,
    count: chores.length,
    weeklyStars: chores.reduce((sum, c) => sum + c.stars * timesPerWeek(c), 0), // one-time chores aren't weekly
  }
}

export function groupChoresByKid(chores, kids) {
  const solo = (kidId) => chores.filter((c) => c.assignees.length === 1 && c.assignees[0] === kidId)
  return {
    kids: kids.map((kid) => ({ kid, ...group(solo(kid.user_id)) })),
    shared: group(chores.filter((c) => c.assignees.length > 1)),
  }
}
