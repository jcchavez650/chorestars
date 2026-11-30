import { localToday, weekDays, addDays, weekStart } from './time.js'

test('localToday uses the family time zone', () => {
  expect(localToday('America/Los_Angeles', new Date('2026-12-01T07:30:00Z'))).toBe('2026-11-30')
  expect(localToday('America/Los_Angeles', new Date('2026-12-01T08:30:00Z'))).toBe('2026-12-01')
  expect(localToday('Asia/Tokyo', new Date('2026-11-30T16:00:00Z'))).toBe('2026-12-01')
})

test('weekDays returns Sunday..Saturday containing the day', () => {
  expect(weekDays('2026-11-30')).toEqual([
    '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
  ])
  expect(weekDays('2026-11-29')[0]).toBe('2026-11-29')
  expect(weekStart('2026-12-05')).toBe('2026-11-29')
})

test('addDays crosses month and year boundaries', () => {
  expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
})
