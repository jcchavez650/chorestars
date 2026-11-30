import { occursOn, previewsFor } from './schedule.js'

const chore = (o = {}) => ({ id: 'c1', title: 'Make bed', emoji: '🛏', stars: 2, time_of_day: null, repeat: 'daily', weekdays: null,
  due_date: null, starts_on: '2026-11-01', active: true, assignees: ['maya'], ...o })

test('occursOn follows the repeat rule and start date', () => {
  expect(occursOn(chore(), '2026-12-03')).toBe(true)
  expect(occursOn(chore({ starts_on: '2026-12-05' }), '2026-12-03')).toBe(false)
  expect(occursOn(chore({ repeat: 'weekly', weekdays: [2, 4] }), '2026-12-03')).toBe(true) // Thursday
  expect(occursOn(chore({ repeat: 'weekly', weekdays: [2, 4] }), '2026-12-02')).toBe(false) // Wednesday
  expect(occursOn(chore({ repeat: 'once', due_date: '2026-12-03' }), '2026-12-03')).toBe(false) // once chores have real instances
  expect(occursOn(chore({ active: false }), '2026-12-03')).toBe(false)
})

test('previewsFor lists upcoming repeating chores for a day, skipping ones that already exist', () => {
  const chores = [chore(), chore({ id: 'c2', title: 'Trash', repeat: 'weekly', weekdays: [4] }), chore({ id: 'c3', title: 'Dishes' })]
  const instances = [{ chore_id: 'c3', day: '2026-12-03' }]
  const out = previewsFor(chores, instances, '2026-12-03')
  expect(out.map((p) => p.title)).toEqual(['Make bed', 'Trash'])
  expect(out[0]).toMatchObject({ id: 'preview-c1-2026-12-03', chore_id: 'c1', day: '2026-12-03', window_start: '2026-12-03',
    status: 'open', claimed_by: null, recurring: true, stars: 2, assignees: ['maya'], preview: true })
})
