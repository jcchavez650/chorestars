import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import Approvals from './Approvals.jsx'
import InstanceActions from './InstanceActions.jsx'
import { renderAs, PAT, MEMBERS, inst } from '../test-utils.jsx'

vi.mock('../api/index.js')

const KIDS = MEMBERS.filter((m) => m.role === 'kid')
const sub = (o = {}) => ({
  id: 's1', instance_id: 'i1', kid_id: 'maya', status: 'pending', photo_path: 'f1/maya/a.jpg', created_at: '2026-11-30T18:00:00Z',
  chore_instances: { title: 'Make bed', emoji: '🛏', stars: 2, day: '2026-11-30' }, ...o,
})

let realtime
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T20:00:00Z'))
  api.listMembers.mockResolvedValue(MEMBERS)
  api.listPendingSubmissions.mockResolvedValue([sub()])
  api.listRedemptions.mockResolvedValue([])
  api.getBalances.mockResolvedValue({ maya: { stars: 5, available: 5, owedCents: 450 }, leo: { stars: 0, available: 0, owedCents: 0 } })
  api.listInstances.mockResolvedValue([])
  api.ensureInstances.mockResolvedValue(null)
  api.photoUrl.mockResolvedValue('https://example.invalid/a.jpg')
  api.subscribeFamily.mockImplementation((_fid, cb) => { realtime = cb; return () => {} })
})
afterEach(() => vi.useRealTimers())

test('approving a photo calls decideSubmission and removes the card', async () => {
  api.decideSubmission.mockResolvedValue(null)
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const card = (await screen.findByText('Make bed')).closest('.card')
  api.listPendingSubmissions.mockResolvedValue([])
  await userEvent.click(within(card).getByRole('button', { name: /approve/i }))
  expect(api.decideSubmission).toHaveBeenCalledWith('s1', true, null)
  await waitFor(() => expect(screen.queryByText('Make bed')).not.toBeInTheDocument())
})

test('sending back requires a note', async () => {
  api.decideSubmission.mockResolvedValue(null)
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const card = (await screen.findByText('Make bed')).closest('.card')
  await userEvent.click(within(card).getByRole('button', { name: /send back/i }))
  const confirm = within(card).getByRole('button', { name: /send it back/i })
  expect(confirm).toBeDisabled()
  await userEvent.type(within(card).getByLabelText(/what needs fixing/i), 'Pillows on the floor')
  await userEvent.click(confirm)
  expect(api.decideSubmission).toHaveBeenCalledWith('s1', false, 'Pillows on the floor')
})

test('a realtime change refetches the inbox', async () => {
  renderAs(PAT, <Approvals />, { route: '/parent' })
  await screen.findByText('Make bed')
  api.listPendingSubmissions.mockResolvedValue([sub(), sub({ id: 's2', chore_instances: { title: 'Dishes', emoji: '🍽', stars: 2, day: '2026-11-30' } })])
  realtime()
  expect(await screen.findByText('Dishes')).toBeInTheDocument()
})

test('reward requests can be approved', async () => {
  api.listRedemptions.mockResolvedValue([{ id: 'r1', kid_id: 'maya', kind: 'reward', title: 'Pick dinner', stars: 4, cents: null, status: 'pending' }])
  api.decideRedemption.mockResolvedValue(null)
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const card = (await screen.findByText(/Pick dinner/)).closest('.card')
  await userEvent.click(within(card).getByRole('button', { name: /approve/i }))
  expect(api.decideRedemption).toHaveBeenCalledWith('r1', true)
})

test('Mark paid shows the amount owed and pays it', async () => {
  api.markPaid.mockResolvedValue(450)
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const btn = await screen.findByRole('button', { name: 'Mark paid $4.50' })
  await userEvent.click(btn)
  expect(api.markPaid).toHaveBeenCalledWith('maya')
})

test('InstanceActions on an approved chore offers only Undo', () => {
  render(<InstanceActions instance={inst({ status: 'approved', claimed_by: 'maya' })} kids={KIDS} onDone={() => {}} />)
  expect(screen.getByRole('button', { name: /undo/i })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /mark done/i })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /excuse/i })).not.toBeInTheDocument()
})

test('InstanceActions: mark done on a shared chore requires picking a kid', async () => {
  api.markDone.mockResolvedValue(null)
  const onDone = vi.fn()
  const shared = inst({ status: 'missed', assignees: ['maya', 'leo'] })
  render(<InstanceActions instance={shared} kids={KIDS} onDone={onDone} />)
  await userEvent.click(screen.getByRole('button', { name: /mark done/i }))
  const confirm = screen.getByRole('button', { name: /^confirm$/i })
  expect(confirm).toBeDisabled()
  await userEvent.selectOptions(screen.getByLabelText(/who did it/i), 'leo')
  await userEvent.click(confirm)
  expect(api.markDone).toHaveBeenCalledWith(shared.id, 'leo', null)
  await waitFor(() => expect(onDone).toHaveBeenCalled())
})

test('InstanceActions: excuse sends the optional note', async () => {
  api.excuse.mockResolvedValue(null)
  const missed = inst({ status: 'missed' })
  render(<InstanceActions instance={missed} kids={KIDS} onDone={() => {}} />)
  await userEvent.click(screen.getByRole('button', { name: /excuse/i }))
  await userEvent.type(screen.getByLabelText(/note/i), 'sick')
  await userEvent.click(screen.getByRole('button', { name: /^confirm$/i }))
  expect(api.excuse).toHaveBeenCalledWith(missed.id, 'sick')
})
