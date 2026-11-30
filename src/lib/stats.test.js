import { outcomeFor, completionRate, streak, mostMissed, rejectedCount, weeklyTrend } from './stats.js'

const M = 'maya', L = 'leo'
let n = 0
const inst = (day, status, { claimed_by = null, assignees = [M], recurring = true, title = 'Bed', chore_id } = {}) => ({
  id: `i${n++}`, day, status, claimed_by, assignees, recurring, title, chore_id: chore_id ?? title,
})
const done = (day, o = {}) => inst(day, 'approved', { claimed_by: M, ...o })

test('outcomeFor classifies instances for a kid', () => {
  expect(outcomeFor(done('2026-11-30'), M)).toBe('done')
  expect(outcomeFor(inst('2026-11-30', 'missed'), M)).toBe('missed')
  expect(outcomeFor(inst('2026-11-30', 'excused'), M)).toBe('skip')
  expect(outcomeFor(inst('2026-11-30', 'pending', { claimed_by: M }), M)).toBe('skip')
  expect(outcomeFor(inst('2026-11-30', 'open'), M)).toBe('skip')
  // sibling claimed a shared chore
  expect(outcomeFor(inst('2026-11-30', 'approved', { claimed_by: L, assignees: [M, L] }), M)).toBe('skip')
  // nobody did a shared chore: missed for every assignee
  expect(outcomeFor(inst('2026-11-30', 'missed', { assignees: [M, L] }), L)).toBe('missed')
  // not assigned
  expect(outcomeFor(inst('2026-11-30', 'missed', { assignees: [L] }), M)).toBe('skip')
})

test('completionRate is done / (done + missed), null when nothing counts', () => {
  const list = [...Array.from({ length: 11 }, (_, i) => done('2026-11-30', { title: `c${i}` })), inst('2026-12-01', 'missed')]
  expect(completionRate(list, M, '2026-11-29', '2026-12-05')).toBeCloseTo(11 / 12)
  expect(completionRate(list, M, '2026-12-06', '2026-12-12')).toBeNull()
  expect(completionRate([inst('2026-11-30', 'excused')], M, '2026-11-29', '2026-12-05')).toBeNull()
})

test('streak counts consecutive fully-done days back from today', () => {
  const list = [
    done('2026-11-27'), done('2026-11-28'), done('2026-11-29'),
    inst('2026-11-26', 'missed'),
  ]
  expect(streak(list, M, '2026-11-29')).toBe(3)
})

test('streak skips days with only excused chores and does not break on them', () => {
  const list = [done('2026-11-27'), inst('2026-11-28', 'excused'), done('2026-11-29')]
  expect(streak(list, M, '2026-11-29')).toBe(2)
})

test('pending days do not break a streak; today with open chores does not break it', () => {
  const list = [
    done('2026-11-27'),
    inst('2026-11-28', 'pending', { claimed_by: M }),
    done('2026-11-29'),
    inst('2026-11-30', 'open'), done('2026-11-30', { title: 'Teeth' }),
  ]
  expect(streak(list, M, '2026-11-30')).toBe(2)
})

test('a sibling-claimed shared chore does not break a streak; one-time chores are ignored', () => {
  const list = [
    done('2026-11-28'),
    inst('2026-11-29', 'approved', { claimed_by: L, assignees: [M, L], title: 'Dishes' }), done('2026-11-29'),
    inst('2026-11-29', 'missed', { recurring: false, title: 'Garage' }),
  ]
  expect(streak(list, M, '2026-11-29')).toBe(2)
})

test('a missed chore on a day breaks the streak even if others were done', () => {
  const list = [done('2026-11-28'), done('2026-11-29'), inst('2026-11-29', 'missed', { title: 'Teeth' })]
  expect(streak(list, M, '2026-11-29')).toBe(0)
})

test('mostMissed lists the top 3 missed chores', () => {
  const list = [
    ...['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'].map((d) => inst(d, 'missed')),
    ...['2026-11-28', '2026-11-29', '2026-11-30'].map((d) => done(d)),
    inst('2026-11-30', 'missed', { title: 'Teeth' }), done('2026-11-29', { title: 'Teeth' }),
    done('2026-11-29', { title: 'Trash' }),
  ]
  expect(mostMissed(list, M, '2026-11-01', '2026-11-30')).toEqual([
    { title: 'Bed', missed: 4, total: 7 },
    { title: 'Teeth', missed: 1, total: 2 },
  ])
})

test('rejectedCount counts rejected submissions in range', () => {
  const subs = [
    { kid_id: M, status: 'rejected', created_at: '2026-11-30T18:00:00Z' },
    { kid_id: M, status: 'approved', created_at: '2026-11-30T18:00:00Z' },
    { kid_id: L, status: 'rejected', created_at: '2026-11-30T18:00:00Z' },
    { kid_id: M, status: 'rejected', created_at: '2026-10-01T18:00:00Z' },
  ]
  expect(rejectedCount(subs, M, '2026-11-29', '2026-12-05')).toBe(1)
})

test('weeklyTrend gives a rate per kid per week, oldest first', () => {
  const list = [done('2026-11-30'), inst('2026-12-01', 'missed'), done('2026-11-24', { claimed_by: L, assignees: [L] })]
  const t = weeklyTrend(list, [M, L], '2026-12-01', 2)
  expect(t).toEqual([
    { week: '2026-11-22', [M]: null, [L]: 1 },
    { week: '2026-11-29', [M]: 0.5, [L]: null },
  ])
})
