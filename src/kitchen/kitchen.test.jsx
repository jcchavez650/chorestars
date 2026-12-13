import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import { fetchForecast } from '../lib/weather.js'
import { AuthContextForTests } from '../auth/AuthProvider.jsx'
import { MEMBERS, inst } from '../test-utils.jsx'
import KitchenScreen from './KitchenScreen.jsx'

vi.mock('../api/index.js')
vi.mock('../lib/weather.js', async (orig) => ({ ...(await orig()), fetchForecast: vi.fn() }))

const FAMILY = { name: 'Chavez', timezone: 'America/Los_Angeles', weather_place: 'Stockton, CA', weather_lat: 37.95, weather_lon: -121.29 }
const KITCHEN = { user_id: 'kit', family_id: 'f1', role: 'kitchen', display_name: 'Kitchen', family: FAMILY }
const NOON = new Date('2026-12-12T19:48:00Z') // Saturday 11:48 AM in Los Angeles
const DAY = '2026-12-12'

const FORECAST = {
  today: { code: 0, high: 61, low: 42, rain: 10, icon: '☀️', label: 'weather.clear' },
  tomorrow: { code: 61, high: 55, low: 44, rain: 80, icon: '🌧️', label: 'weather.rain' },
}
const row = (title, o) => inst({ title, emoji: '⭐', day: DAY, ...o })
const instances = () => [
  row('Make bed', { status: 'approved', assignees: ['maya'] }),
  row('Trash', { status: 'pending', assignees: ['maya'] }),
  row('Room', { status: 'open', assignees: ['maya'] }),
  row('Dog', { status: 'open', assignees: ['leo'] }),
  row('Homework', { status: 'approved', assignees: ['leo'] }),
  row('Piano', { status: 'excused', assignees: ['leo'] }),
  row('Dishes', { status: 'approved', assignees: ['maya', 'leo'], claimed_by: 'leo' }),
]
const photo = (id, created_at) => ({ id, created_at, url: `https://photos.test/${id}.jpg` })

let realtime
let auth

function renderKitchen(me = KITCHEN, props = {}) {
  auth = { loading: false, session: { user: { id: me.user_id } }, me, refresh: vi.fn(async () => {}) }
  return render(
    <MemoryRouter initialEntries={['/kitchen']}>
      <AuthContextForTests.Provider value={auth}>
        <Routes>
          <Route path="/kitchen" element={<KitchenScreen {...props} />} />
          <Route path="/parent" element={<p>parent home</p>} />
        </Routes>
      </AuthContextForTests.Provider>
    </MemoryRouter>,
  )
}

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
async function mount(me, props) {
  const view = renderKitchen(me, props)
  await tick()
  return view
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOON)
  realtime = null
  api.listInstances.mockResolvedValue(instances())
  api.listMembers.mockResolvedValue(MEMBERS)
  api.listKitchenPhotos.mockResolvedValue([])
  api.subscribeFamily.mockImplementation((_fid, cb) => { realtime = cb; return () => {} })
  fetchForecast.mockResolvedValue(FORECAST)
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  delete navigator.wakeLock
})

test('shows time and full date in the family time zone', async () => {
  await mount()
  expect(screen.getByText(/11:48\s*AM/)).toBeInTheDocument()
  expect(screen.getByText('Saturday, December 12')).toBeInTheDocument()
})

test("shows today's and tomorrow's weather", async () => {
  await mount()
  expect(fetchForecast).toHaveBeenCalledWith(37.95, -121.29)
  expect(screen.getByText('61°/42°')).toBeInTheDocument()
  expect(screen.getByText('55°/44°')).toBeInTheDocument()
  expect(screen.getByText('Clear')).toBeInTheDocument()
  expect(screen.getByText('Rain')).toBeInTheDocument()
  expect(screen.getByText('80% rain')).toBeInTheDocument()
})

test('shows the set-location hint when the family has none', async () => {
  await mount({ ...KITCHEN, family: { ...FAMILY, weather_lat: null, weather_lon: null, weather_place: null } })
  expect(screen.getByText('Set a weather location in Family Settings.')).toBeInTheDocument()
  expect(fetchForecast).not.toHaveBeenCalled()
})

test('renders a card per kid listing only what is left, with X of Y done, and a Shared card', async () => {
  await mount()
  const maya = screen.getByRole('region', { name: 'Maya' })
  expect(within(maya).getByText('1 of 3 done')).toBeInTheDocument()
  for (const t of ['Trash', 'Room']) expect(within(maya).getByText(t)).toBeInTheDocument() // waiting + to do
  expect(within(maya).queryByText('Make bed')).not.toBeInTheDocument() // done: hidden
  const leo = screen.getByRole('region', { name: 'Leo' })
  expect(within(leo).getByText('1 of 2 done')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Shared' })).getByText('1 of 1 done')).toBeInTheDocument()
})

test('a card with nothing left says All done', async () => {
  await mount()
  const shared = screen.getByRole('region', { name: 'Shared' })
  expect(within(shared).queryByText('Dishes')).not.toBeInTheDocument()
  expect(within(shared).getByText('All done! 🎉')).toBeInTheDocument()
})

test('excused chores are hidden like finished ones', async () => {
  await mount()
  const leo = screen.getByRole('region', { name: 'Leo' })
  expect(within(leo).queryByText('Piano')).not.toBeInTheDocument()
  expect(within(leo).getByText('Dog')).toBeInTheDocument()
})

test('a kid with no chores says so, and the Shared card is omitted when there are none', async () => {
  api.listInstances.mockResolvedValue(instances().filter((i) => i.assignees.length === 1 && i.assignees[0] === 'maya'))
  await mount()
  expect(within(screen.getByRole('region', { name: 'Leo' })).getByText('No chores today')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Shared' })).not.toBeInTheDocument()
})

test('updates a row when a realtime change arrives', async () => {
  await mount()
  const maya = () => screen.getByRole('region', { name: 'Maya' })
  expect(within(maya()).getByText('1 of 3 done')).toBeInTheDocument()
  const calls = api.listInstances.mock.calls.length
  api.listInstances.mockResolvedValue(instances().map((i) => (i.title === 'Room' ? { ...i, status: 'approved' } : i)))
  await act(async () => { realtime() })
  await tick()
  expect(api.listInstances.mock.calls.length).toBeGreaterThan(calls)
  expect(within(maya()).getByText('2 of 3 done')).toBeInTheDocument()
})

test('rolls over to the new day at local midnight', async () => {
  vi.setSystemTime(new Date('2026-12-13T07:59:00Z')) // 23:59 on the 12th in Los Angeles
  await mount()
  expect(api.listInstances).toHaveBeenLastCalledWith(DAY, DAY)
  api.listInstances.mockClear()
  await tick(30_000) // 23:59:30, not midnight yet
  expect(api.listInstances).not.toHaveBeenCalled()
  await tick(32_000) // just past midnight plus the 1 s margin
  expect(api.listInstances).toHaveBeenCalledWith('2026-12-13', '2026-12-13')
})

test('keeps last data and shows offline when a fetch fails', async () => {
  await mount()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  api.listInstances.mockRejectedValue(new Error('network'))
  await tick(5 * 60_000)
  expect(within(screen.getByRole('region', { name: 'Maya' })).getByText('1 of 3 done')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Offline')
  api.listInstances.mockResolvedValue(instances())
  await tick(5 * 60_000)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test("keeps the last forecast with 'updated N ago' when weather fails", async () => {
  await mount()
  fetchForecast.mockRejectedValue(new Error('down'))
  await tick(30 * 60_000)
  expect(screen.getByText('61°/42°')).toBeInTheDocument()
  expect(screen.getByText('updated 30 min ago')).toBeInTheDocument()
})

test('rotates photos every 20 seconds', async () => {
  api.listKitchenPhotos.mockResolvedValue([photo('a', '2026-12-01T00:00:00Z'), photo('b', '2026-12-05T00:00:00Z')])
  await mount()
  const src = () => screen.getByRole('img', { name: 'Family photo' }).getAttribute('src')
  expect(src()).toBe('https://photos.test/b.jpg') // newest first
  await tick(19_000)
  expect(src()).toBe('https://photos.test/b.jpg')
  await tick(1_000)
  expect(src()).toBe('https://photos.test/a.jpg')
  await tick(20_000)
  expect(src()).toBe('https://photos.test/b.jpg')
})

test('refreshes the photo list every 60 seconds', async () => {
  await mount()
  const n = api.listKitchenPhotos.mock.calls.length
  await tick(59_000)
  expect(api.listKitchenPhotos.mock.calls.length).toBe(n)
  await tick(1_000)
  expect(api.listKitchenPhotos.mock.calls.length).toBe(n + 1)
})

test('several realtime photo events within 1.5 seconds cause one photo reload', async () => {
  await mount()
  const n = api.listKitchenPhotos.mock.calls.length
  for (let i = 0; i < 4; i++) {
    await act(async () => { realtime({ table: 'family_photos' }) })
    await tick(300)
  }
  expect(api.listKitchenPhotos.mock.calls.length).toBe(n) // still waiting for the burst to end
  await tick(1_500)
  expect(api.listKitchenPhotos.mock.calls.length).toBe(n + 1)
  await tick(1_500)
  expect(api.listKitchenPhotos.mock.calls.length).toBe(n + 1)
})

test('shows the empty state with no photos', async () => {
  await mount()
  expect(screen.getByText('Share photos from the ChoreStars app')).toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Family photo' })).not.toBeInTheDocument()
})

test('skips a photo that fails to load', async () => {
  api.listKitchenPhotos.mockResolvedValue([photo('a', '2026-12-01T00:00:00Z'), photo('b', '2026-12-05T00:00:00Z')])
  await mount()
  fireEvent.error(screen.getByRole('img', { name: 'Family photo' }))
  expect(screen.getByRole('img', { name: 'Family photo' })).toHaveAttribute('src', 'https://photos.test/a.jpg')
  fireEvent.error(screen.getByRole('img', { name: 'Family photo' }))
  expect(screen.queryByRole('img', { name: 'Family photo' })).not.toBeInTheDocument()
  expect(screen.getByText('Share photos from the ChoreStars app')).toBeInTheDocument()
})

test('night mode dims and pauses photos between 22:00 and 06:00', async () => {
  vi.setSystemTime(new Date('2026-12-13T07:00:00Z')) // 23:00 in Los Angeles
  api.listKitchenPhotos.mockResolvedValue([photo('a', '2026-12-01T00:00:00Z')])
  const { container } = await mount()
  expect(container.querySelector('.kitchen')).toHaveClass('night')
  expect(screen.queryByRole('img', { name: 'Family photo' })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Maya' })).toBeInTheDocument()
  expect(screen.getByText(/11:00\s*PM/)).toBeInTheDocument()
  expect(screen.queryByText('61°/42°')).not.toBeInTheDocument()
  // Daytime is not night.
  vi.setSystemTime(new Date('2026-12-13T14:00:00Z')) // 06:00
  await tick(15_000)
  expect(container.querySelector('.kitchen')).not.toHaveClass('night')
})

test('at 03:00 it reloads when the last fetch worked', async () => {
  vi.setSystemTime(new Date('2026-12-12T10:50:00Z')) // 02:50 in Los Angeles
  const reload = vi.fn()
  await mount(KITCHEN, { reload })
  await tick(9 * 60_000)
  expect(reload).not.toHaveBeenCalled()
  await tick(60_000)
  expect(reload).toHaveBeenCalledTimes(1)
})

test('at 03:00 with a failed last fetch it waits, then reloads after the next success', async () => {
  vi.setSystemTime(new Date('2026-12-12T10:58:00Z')) // 02:58
  const reload = vi.fn()
  await mount(KITCHEN, { reload })
  api.listInstances.mockRejectedValue(new Error('network'))
  await act(async () => { realtime() })
  await tick()
  await tick(2 * 60_000) // 03:00
  expect(reload).not.toHaveBeenCalled()
  api.listInstances.mockResolvedValue(instances())
  await tick(5 * 60_000) // the 5-minute fetch succeeds
  expect(reload).toHaveBeenCalledTimes(1)
})

test('coming back online re-fetches instead of reloading', async () => {
  const reload = vi.fn()
  await mount(KITCHEN, { reload })
  const chores = api.listInstances.mock.calls.length
  const forecasts = fetchForecast.mock.calls.length
  const photos = api.listKitchenPhotos.mock.calls.length
  await act(async () => { window.dispatchEvent(new Event('online')) })
  await tick()
  expect(api.listInstances.mock.calls.length).toBe(chores + 1)
  expect(fetchForecast.mock.calls.length).toBe(forecasts + 1)
  expect(api.listKitchenPhotos.mock.calls.length).toBe(photos + 1)
  expect(reload).not.toHaveBeenCalled()
})

test('asks to keep the screen awake when the browser can', async () => {
  const request = vi.fn().mockResolvedValue({ release: vi.fn() })
  navigator.wakeLock = { request }
  await mount()
  expect(request).toHaveBeenCalledWith('screen')
})

describe('exit', () => {
  // RTL's userEvent waits on real timers, which are faked here, so drive the form with fireEvent.
  async function openExit() {
    await mount()
    fireEvent.click(screen.getByRole('button', { name: 'Exit' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'pat@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in and exit' }))
    await tick()
  }

  test('asks for parent credentials, exits the kitchen, refreshes and goes to /parent', async () => {
    api.exitKitchen.mockResolvedValue()
    await openExit()
    expect(api.exitKitchen).toHaveBeenCalledWith('pat@example.com', 'secret1', 'f1')
    expect(auth.refresh).toHaveBeenCalled()
    expect(api.exitKitchen.mock.invocationCallOrder[0]).toBeLessThan(auth.refresh.mock.invocationCallOrder[0])
    expect(screen.getByText('parent home')).toBeInTheDocument()
  })

  test('a wrong password shows the message and stays in kitchen mode', async () => {
    api.exitKitchen.mockRejectedValue(new Error('invalid_login'))
    await openExit()
    expect(screen.getByRole('alert')).toHaveTextContent('Wrong email or password')
    expect(auth.refresh).not.toHaveBeenCalled()
    expect(screen.queryByText('parent home')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Maya' })).toBeInTheDocument()
  })

  test('credentials that are not a parent of this family are rejected and kitchen mode stays', async () => {
    api.exitKitchen.mockRejectedValue(new Error('not_family_parent'))
    await openExit()
    expect(screen.getByRole('alert')).toHaveTextContent('Only a parent in this family can exit')
    expect(screen.queryByText('parent home')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Maya' })).toBeInTheDocument()
  })
})

test('a long list switches to one line per chore so it fits; a short list does not', async () => {
  const many = Array.from({ length: 8 }, (_, i) => row(`Chore ${i}`, { status: 'open', assignees: ['maya'] }))
  api.listInstances.mockResolvedValue([...many, row('Dog', { status: 'open', assignees: ['leo'] })])
  await mount()
  expect(within(screen.getByRole('region', { name: 'Maya' })).getByRole('list')).toHaveClass('dense')
  expect(within(screen.getByRole('region', { name: 'Leo' })).getByRole('list')).not.toHaveClass('dense')
})
