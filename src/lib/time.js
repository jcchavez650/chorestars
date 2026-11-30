// Dates are plain 'YYYY-MM-DD' strings in the family's local calendar.

export function localToday(timezone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

const toUTC = (day) => new Date(`${day}T00:00:00Z`)
const fromUTC = (d) => d.toISOString().slice(0, 10)

export function addDays(day, n) {
  const d = toUTC(day)
  d.setUTCDate(d.getUTCDate() + n)
  return fromUTC(d)
}

export function dayOfWeek(day) {
  return toUTC(day).getUTCDay()
}

export function weekStart(day) {
  return addDays(day, -dayOfWeek(day))
}

export function weekDays(day) {
  const start = weekStart(day)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export const DAY_LETTERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
