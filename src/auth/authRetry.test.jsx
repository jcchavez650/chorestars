import { act, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import { AuthProvider, useAuth } from './AuthProvider.jsx'

vi.mock('../api/index.js')

function Probe() {
  const { loading, session, me } = useAuth()
  return <p>{loading ? 'loading' : session ? `in:${me?.display_name}` : 'welcome'}</p>
}

beforeEach(() => {
  vi.useFakeTimers()
  api.onAuthChange.mockReturnValue(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

test('a stored session whose profile cannot be fetched stays out of Welcome and recovers by itself', async () => {
  api.getSession.mockResolvedValue({ user: { id: 'k' } })
  api.getMe.mockRejectedValue(new Error('network'))
  render(<AuthProvider><Probe /></AuthProvider>)
  await tick()
  expect(screen.getByText('loading')).toBeInTheDocument()
  await tick(30_000)
  expect(api.getMe).toHaveBeenCalledTimes(2)
  expect(screen.getByText('loading')).toBeInTheDocument()
  api.getMe.mockResolvedValue({ user_id: 'k', display_name: 'Kitchen' })
  await tick(30_000)
  expect(screen.getByText('in:Kitchen')).toBeInTheDocument()
  await tick(120_000)
  expect(api.getMe).toHaveBeenCalledTimes(3) // retrying stops once it works
})

test('with no session it shows Welcome as before', async () => {
  api.getSession.mockResolvedValue(null)
  render(<AuthProvider><Probe /></AuthProvider>)
  await tick()
  expect(screen.getByText('welcome')).toBeInTheDocument()
})

test('a non-network profile error signs out instead of retrying', async () => {
  api.getSession.mockResolvedValue({ user: { id: 'k' } })
  api.getMe.mockRejectedValue(new Error('permission denied'))
  render(<AuthProvider><Probe /></AuthProvider>)
  await tick()
  expect(screen.getByText('welcome')).toBeInTheDocument()
  await tick(60_000)
  expect(api.getMe).toHaveBeenCalledTimes(1)
})

test('a network blip keeps the same user signed in but never shows the previous user to a new one', async () => {
  let authChanged
  api.onAuthChange.mockImplementation((cb) => { authChanged = cb; return () => {} })
  api.getSession.mockResolvedValue({ user: { id: 'a' } })
  api.getMe.mockResolvedValue({ user_id: 'a', display_name: 'Alice' })
  render(<AuthProvider><Probe /></AuthProvider>)
  await tick()
  expect(screen.getByText('in:Alice')).toBeInTheDocument()
  // same user, network down: keep showing Alice
  api.getMe.mockRejectedValue(new Error('network'))
  await act(async () => { authChanged() })
  await tick()
  expect(screen.getByText('in:Alice')).toBeInTheDocument()
  // a different user signs in while the network is down: no Alice
  api.getSession.mockResolvedValue({ user: { id: 'b' } })
  await act(async () => { authChanged() })
  await tick()
  expect(screen.getByText('loading')).toBeInTheDocument()
  api.getMe.mockResolvedValue({ user_id: 'b', display_name: 'Bob' })
  await tick(30_000)
  expect(screen.getByText('in:Bob')).toBeInTheDocument()
})
