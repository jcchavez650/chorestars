import { groupChoresByKid } from './choreGroups.js'

const KIDS = [{ user_id: 'jc', display_name: 'Johncarlo' }, { user_id: 'sam', display_name: 'Samir' }, { user_id: 'new', display_name: 'Ana' }]
const c = (o) => ({ id: o.title, emoji: '⭐', stars: 1, time_of_day: null, repeat: 'daily', weekdays: null, due_date: null, assignees: ['jc'], ...o })

test('chores are grouped per kid into every day, certain days and one-time, with shared ones separate', () => {
  const chores = [
    c({ title: 'Make bed', stars: 5 }),
    c({ title: 'Brush teeth (morning)', time_of_day: '07:30:00' }),
    c({ title: 'Water the plants', stars: 2, repeat: 'weekly', weekdays: [3, 6] }),
    c({ title: 'Clean garage', stars: 10, repeat: 'once', due_date: '2026-12-20' }),
    c({ title: 'Trash', stars: 3, repeat: 'weekly', weekdays: [1], assignees: ['sam'] }),
    c({ title: 'Empty the dishwasher', stars: 2, assignees: ['jc', 'sam'] }),
  ]
  const { kids, shared } = groupChoresByKid(chores, KIDS)
  const jc = kids[0]
  expect(jc.kid.display_name).toBe('Johncarlo')
  expect(jc.daily.map((x) => x.title)).toEqual(['Brush teeth (morning)', 'Make bed']) // timed first, then A–Z
  expect(jc.weekly.map((x) => x.title)).toEqual(['Water the plants'])
  expect(jc.once.map((x) => x.title)).toEqual(['Clean garage'])
  expect(jc.count).toBe(4)
  expect(jc.weeklyStars).toBe(5 * 7 + 1 * 7 + 2 * 2) // one-time chores are not part of the weekly total
  expect(kids[1]).toMatchObject({ count: 1, weeklyStars: 3 })
  expect(kids[2]).toMatchObject({ count: 0, weeklyStars: 0 }) // a kid with no chores still gets a section
  expect(shared.daily.map((x) => x.title)).toEqual(['Empty the dishwasher'])
  expect(shared).toMatchObject({ count: 1, weeklyStars: 14 })
})
