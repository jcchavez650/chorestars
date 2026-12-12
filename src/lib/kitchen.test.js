import { describe, it, expect } from 'vitest'
import { groupForKitchen, rowState, isNight, msUntilLocalTime, photoOrder } from './kitchen.js'

const TODAY = '2027-03-10'
const members = [
  { user_id: 'k2', role: 'kid', display_name: 'Zoe' },
  { user_id: 'p1', role: 'parent', display_name: 'Mom' },
  { user_id: 'k1', role: 'kid', display_name: 'Abe' },
  { user_id: 'kit', role: 'kitchen', display_name: 'Kitchen' },
]
let n = 0
const inst = (o = {}) => ({
  id: `i${++n}`, status: 'open', claimed_by: null, emoji: '🧹', title: 'Chore', title_es: 'Tarea',
  window_start: TODAY, day: TODAY, stars: 1, time_of_day: null, assignees: ['k1'], ...o,
})

describe('groupForKitchen', () => {
  it('groups single-assignee chores per kid and multi-assignee into shared', () => {
    const a = inst({ assignees: ['k1'] })
    const b = inst({ assignees: ['k2'] })
    const c = inst({ assignees: ['k1', 'k2'], status: 'approved', claimed_by: 'k2' })
    const { kids, shared } = groupForKitchen([a, b, c], members, TODAY)
    expect(kids.map((k) => k.kid.user_id)).toEqual(['k1', 'k2']) // ordered by display_name
    expect(kids[0].rows).toEqual([a])
    expect(kids[1].rows).toEqual([b])
    expect(shared.rows).toEqual([c])
    expect(shared.rows[0].claimed_by).toBe('k2')
    expect(shared).toMatchObject({ done: 1, total: 1 })
  })

  it('excludes excused from total and sorts todo, waiting, done, excused', () => {
    const ex = inst({ status: 'excused', title: 'A' })
    const done = inst({ status: 'approved', title: 'B' })
    const wait = inst({ status: 'pending', title: 'C' })
    const todo = inst({ status: 'open', title: 'D' })
    const { kids } = groupForKitchen([ex, done, wait, todo], members, TODAY)
    expect(kids[0].rows).toEqual([todo, wait, done, ex])
    expect(kids[0]).toMatchObject({ done: 1, total: 3 })
  })

  it('sorts within a state by time_of_day then title', () => {
    const late = inst({ time_of_day: '18:00', title: 'A' })
    const early = inst({ time_of_day: '07:00', title: 'Z' })
    const none = inst({ title: 'B' })
    const { kids } = groupForKitchen([none, late, early], members, TODAY)
    expect(kids[0].rows).toEqual([early, late, none])
  })

  it('includes one-time chores whose window covers today and drops others', () => {
    const covers = inst({ window_start: '2027-03-08', day: '2027-03-12' })
    const past = inst({ window_start: '2027-03-01', day: '2027-03-09' })
    const future = inst({ window_start: '2027-03-11', day: '2027-03-11' })
    const { kids } = groupForKitchen([covers, past, future], members, TODAY)
    expect(kids[0].rows).toEqual([covers])
  })

  it('a kid with no chores gets an empty card, and shared is null when there are none', () => {
    const { kids, shared } = groupForKitchen([inst({ assignees: ['k1'] })], members, TODAY)
    expect(kids[1]).toEqual({ kid: members[0], rows: [], done: 0, total: 0 })
    expect(shared).toBeNull()
    expect(groupForKitchen([], members, TODAY).shared).toBeNull()
  })

  it('the kitchen member and parents never get a card', () => {
    const { kids } = groupForKitchen([inst({ assignees: ['p1'] }), inst({ assignees: ['kit'] })], members, TODAY)
    expect(kids.map((k) => k.kid.role)).toEqual(['kid', 'kid'])
    expect(kids.every((k) => k.rows.length === 0)).toBe(true)
  })

  it('shared counts exclude excused', () => {
    const s1 = inst({ assignees: ['k1', 'k2'], status: 'excused' })
    const s2 = inst({ assignees: ['k1', 'k2'] })
    const { shared } = groupForKitchen([s1, s2], members, TODAY)
    expect(shared).toMatchObject({ done: 0, total: 1 })
    expect(shared.rows).toEqual([s2, s1])
  })
})

describe('rowState', () => {
  it('maps statuses', () => {
    expect(rowState({ status: 'open' })).toBe('todo')
    expect(rowState({ status: 'pending' })).toBe('waiting')
    expect(rowState({ status: 'approved' })).toBe('done')
    expect(rowState({ status: 'excused' })).toBe('excused')
  })
  it("treats 'missed' as todo (cannot occur for today, but display it as to-do if it does)", () => {
    expect(rowState({ status: 'missed' })).toBe('todo')
    const m = inst({ status: 'missed' })
    const { kids } = groupForKitchen([m], members, TODAY)
    expect(kids[0]).toMatchObject({ rows: [m], done: 0, total: 1 })
  })
})

describe('isNight', () => {
  const LA = 'America/Los_Angeles'
  it('is true at 22:00 and 05:59 and false at 06:00 and 21:59 local', () => {
    expect(isNight(LA, new Date('2027-01-15T06:00:00Z'))).toBe(true) // 22:00 PST
    expect(isNight(LA, new Date('2027-01-15T13:59:00Z'))).toBe(true) // 05:59 PST
    expect(isNight(LA, new Date('2027-01-15T14:00:00Z'))).toBe(false) // 06:00 PST
    expect(isNight(LA, new Date('2027-01-15T05:59:00Z'))).toBe(false) // 21:59 PST
  })
  it('is true at local midnight', () => {
    expect(isNight(LA, new Date('2027-01-15T08:00:00Z'))).toBe(true)
  })
})

describe('msUntilLocalTime', () => {
  const LA = 'America/Los_Angeles'
  const MIN = 60000
  it('gives midnight from 23:30 LA = 30 min', () => {
    expect(msUntilLocalTime(LA, 0, new Date('2027-01-16T07:30:00Z'))).toBe(30 * MIN)
  })
  it('gives the next 03:00 later the same day or tomorrow', () => {
    expect(msUntilLocalTime(LA, 3, new Date('2027-01-15T10:00:00Z'))).toBe(60 * MIN) // 02:00 PST
    expect(msUntilLocalTime(LA, 3, new Date('2027-01-15T11:00:00Z'))).toBe(24 * 60 * MIN) // exactly 03:00 -> next day
  })
  it('handles the spring-forward day 2027-03-14', () => {
    // 00:30 PST on 3/14 -> midnight 3/15 PDT is a 23-hour day: 22.5 h
    expect(msUntilLocalTime(LA, 0, new Date('2027-03-14T08:30:00Z'))).toBe(22.5 * 60 * MIN)
    // 01:00 PST -> 03:00 PDT (02:00 does not exist) is 1 h; 03:00 target at 01:00 PST
    expect(msUntilLocalTime(LA, 3, new Date('2027-03-14T09:00:00Z'))).toBe(60 * MIN)
    // 23:30 PST on 3/13 -> midnight is still 30 min
    expect(msUntilLocalTime(LA, 0, new Date('2027-03-14T07:30:00Z'))).toBe(30 * MIN)
  })
  it('handles the fall-back day 2027-11-07', () => {
    // 00:30 PDT 11/7 -> midnight 11/8 PST is a 25-hour day: 24.5 h
    expect(msUntilLocalTime(LA, 0, new Date('2027-11-07T07:30:00Z'))).toBe(24.5 * 60 * MIN)
  })
})

describe('photoOrder', () => {
  const photos = Array.from({ length: 15 }, (_, i) => ({ id: `p${i}`, created_at: new Date(Date.UTC(2027, 0, 1 + i)).toISOString() }))
  const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }

  it('puts the 10 newest first (newest to oldest) and the rest after', () => {
    const out = photoOrder([...photos].reverse(), seeded(7))
    expect(out.slice(0, 10).map((p) => p.id)).toEqual(['p14', 'p13', 'p12', 'p11', 'p10', 'p9', 'p8', 'p7', 'p6', 'p5'])
    expect(out.slice(10).map((p) => p.id).sort()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4'])
    expect(out).toHaveLength(15)
  })
  it('shuffles the rest deterministically for a seeded random, without mutating input', () => {
    const input = [...photos]
    const a = photoOrder(input, seeded(42)).map((p) => p.id)
    const b = photoOrder(input, seeded(42)).map((p) => p.id)
    expect(a).toEqual(b)
    expect(input).toEqual(photos)
    // random() = 0 each time: Fisher-Yates swaps each index with 0, from [p4..p0]
    const zero = photoOrder(photos, () => 0).slice(10).map((p) => p.id)
    expect(zero).toEqual(['p3', 'p2', 'p1', 'p0', 'p4'])
  })
  it('handles empty and short lists', () => {
    expect(photoOrder([])).toEqual([])
    expect(photoOrder(photos.slice(0, 3)).map((p) => p.id)).toEqual(['p2', 'p1', 'p0'])
  })
})
