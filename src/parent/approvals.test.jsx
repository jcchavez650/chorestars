import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import Approvals from './Approvals.jsx'
import ParentApp from './ParentApp.jsx'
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
  api.listPendingPhotos.mockResolvedValue([])
  api.countPendingPhotos.mockResolvedValue(0)
  api.listInstances.mockResolvedValue([])
  api.listChores.mockResolvedValue([])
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

test("today's chores are grouped by kid, with shared chores in their own group", async () => {
  api.listInstances.mockResolvedValue([
    inst({ title: 'Make bed', assignees: ['maya'] }),
    inst({ title: 'Trash', assignees: ['leo'] }),
    inst({ title: 'Dishes', assignees: ['maya', 'leo'] }),
  ])
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const maya = await screen.findByRole('region', { name: "Maya's chores" })
  const leo = screen.getByRole('region', { name: "Leo's chores" })
  const shared = screen.getByRole('region', { name: 'Shared chores' })
  expect(within(maya).getByText('Make bed')).toBeInTheDocument()
  expect(within(maya).queryByText('Trash')).not.toBeInTheDocument()
  expect(within(leo).getByText('Trash')).toBeInTheDocument()
  expect(within(shared).getByText('Dishes')).toBeInTheDocument()
})

test('the day picker shows an earlier day with its override buttons', async () => {
  api.listInstances.mockImplementation(async (from) =>
    from === '2026-11-29' ? [inst({ title: 'Teeth', day: '2026-11-29', status: 'missed', assignees: ['maya'] })] : [])
  renderAs(PAT, <Approvals />, { route: '/parent' })
  await userEvent.click(await screen.findByRole('button', { name: /sun 29/i }))
  const maya = await screen.findByRole('region', { name: "Maya's chores" })
  expect(within(maya).getByText('Teeth')).toBeInTheDocument()
  expect(within(maya).getByRole('button', { name: /excuse/i })).toBeInTheDocument()
  expect(api.listInstances).toHaveBeenCalledWith('2026-11-29', '2026-11-29')
})

test('the day picker can go back a week but not past this week', async () => {
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const next = await screen.findByRole('button', { name: /next week/i })
  expect(next).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: /previous week/i }))
  expect(screen.getByRole('button', { name: /sun 22/i })).toBeInTheDocument()
  expect(next).toBeEnabled()
})

test('a future day shows upcoming chores without override buttons', async () => {
  api.listChores.mockResolvedValue([{ id: 'c1', title: 'Make bed', emoji: '🛏', stars: 2, time_of_day: null, repeat: 'daily',
    weekdays: null, due_date: null, starts_on: '2026-11-01', active: true, assignees: ['maya'] }])
  renderAs(PAT, <Approvals />, { route: '/parent' })
  await userEvent.click(await screen.findByRole('button', { name: /wed 2/i }))
  const maya = await screen.findByRole('region', { name: "Maya's chores" })
  expect(within(maya).getByText('Make bed')).toBeInTheDocument()
  expect(within(maya).getByText('Coming up')).toBeInTheDocument()
  expect(within(maya).queryByRole('button')).not.toBeInTheDocument()
})

const pend = (o = {}) => ({ id: 'p1', status: 'pending', hidden: false, uploaded_by: 'maya', created_at: '2026-11-30T18:00:00Z', url: 'https://example.invalid/p1.jpg', ...o })

test("lists kids' pending photos with approve and decline", async () => {
  api.listPendingPhotos.mockResolvedValue([pend()])
  renderAs(PAT, <Approvals />, { route: '/parent' })
  expect(await screen.findByRole('heading', { name: 'Kitchen photos' })).toBeInTheDocument()
  const card = (await screen.findByText('Shared by Maya')).closest('.card')
  expect(within(card).getByRole('img')).toHaveAttribute('src', 'https://example.invalid/p1.jpg')
  expect(within(card).getByRole('button', { name: /approve/i })).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: /decline/i })).toBeInTheDocument()
})

test('no Kitchen photos section when nothing is pending', async () => {
  renderAs(PAT, <Approvals />, { route: '/parent' })
  await screen.findByText('Make bed')
  expect(screen.queryByRole('heading', { name: 'Kitchen photos' })).not.toBeInTheDocument()
})

test('approving calls decidePhoto(id, true) and removes it from the list', async () => {
  api.listPendingPhotos.mockResolvedValue([pend()])
  api.decidePhoto.mockResolvedValue(null)
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const card = (await screen.findByAltText('Shared photo')).closest('.card')
  api.listPendingPhotos.mockResolvedValue([])
  await userEvent.click(within(card).getByRole('button', { name: /approve/i }))
  expect(api.decidePhoto).toHaveBeenCalledWith('p1', true)
  await waitFor(() => expect(screen.queryByAltText('Shared photo')).not.toBeInTheDocument())
})

test('declining calls decidePhoto(id, false)', async () => {
  api.listPendingPhotos.mockResolvedValue([pend()])
  api.decidePhoto.mockResolvedValue(null)
  renderAs(PAT, <Approvals />, { route: '/parent' })
  const card = (await screen.findByAltText('Shared photo')).closest('.card')
  await userEvent.click(within(card).getByRole('button', { name: /decline/i }))
  expect(api.decidePhoto).toHaveBeenCalledWith('p1', false)
})

test('pending photos count toward the Approvals badge, counted without signing URLs', async () => {
  api.countPendingPhotos.mockResolvedValue(2)
  api.listFamilyPhotos.mockResolvedValue([])
  api.listRedemptions.mockResolvedValue([{ id: 'r1', kid_id: 'maya', kind: 'cash', cents: 100, stars: 1, status: 'pending' }])
  // On the photos screen, so only the badge could ask for pending photos.
  renderAs(PAT, <ParentApp />, { route: '/parent/photos' })
  // 1 pending submission + 1 pending redemption + 2 pending photos
  expect(await screen.findByLabelText('4 waiting')).toBeInTheDocument()
  expect(api.countPendingPhotos).toHaveBeenCalled()
  expect(api.listPendingPhotos).not.toHaveBeenCalled()
})

test('a failing photo query does not hide chore approvals or break the badge', async () => {
  api.listPendingPhotos.mockRejectedValue(new Error('boom'))
  api.countPendingPhotos.mockRejectedValue(new Error('boom'))
  renderAs(PAT, <ParentApp />, { route: '/parent' })
  expect(await screen.findByText('Make bed')).toBeInTheDocument()
  expect(await screen.findByLabelText('1 waiting')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
