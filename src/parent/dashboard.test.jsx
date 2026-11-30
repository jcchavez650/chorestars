import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import Dashboard from './Dashboard.jsx'
import { renderAs, PAT, MEMBERS, inst } from '../test-utils.jsx'

vi.mock('../api/index.js')
// recharts needs layout measurements jsdom doesn't have; the chart itself isn't under test here.
vi.mock('./TrendChart.jsx', () => ({ default: () => <div data-testid="trend" /> }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T20:00:00Z'))
  api.listMembers.mockResolvedValue(MEMBERS)
  api.listSubmissions.mockResolvedValue([])
  api.ensureInstances.mockResolvedValue(null)
  api.getBalances.mockResolvedValue({ maya: { stars: 12, available: 12, owedCents: 450 }, leo: { stars: -3, available: -3, owedCents: 0 } })
  const mayaDone = Array.from({ length: 11 }, (_, i) =>
    inst({ title: `Chore ${i}`, day: i < 6 ? '2026-11-29' : '2026-11-30', status: 'approved', claimed_by: 'maya' }))
  api.listInstances.mockResolvedValue([...mayaDone, inst({ title: 'Teeth', day: '2026-11-29', status: 'missed' })])
})
afterEach(() => vi.useRealTimers())

const row = (label) => screen.getByRole('row', { name: new RegExp(`^${label}`) })

test('shows completion rate this week per kid', async () => {
  renderAs(PAT, <Dashboard />, { route: '/parent/dashboard' })
  await screen.findAllByText('92%')
  expect(within(row('This week')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['92%', '—'])
})

test('a negative star balance is shown in red', async () => {
  renderAs(PAT, <Dashboard />, { route: '/parent/dashboard' })
  await screen.findAllByText('92%')
  const cell = within(row('Stars')).getAllByRole('cell')[1]
  expect(cell).toHaveTextContent('-3⭐')
  expect(cell.querySelector('.negative')).not.toBeNull()
})

test('shows owed money, most-missed chores, and a kid detail view', async () => {
  renderAs(PAT, <Dashboard />, { route: '/parent/dashboard' })
  await screen.findAllByText('92%')
  expect(within(row('Owed')).getAllByRole('cell')[0]).toHaveTextContent('$4.50')
  expect(screen.getByText(/Teeth/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /see maya's last 14 days/i }))
  expect(await screen.findAllByRole('button', { name: /undo/i })).not.toHaveLength(0)
})
