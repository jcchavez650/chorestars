import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import * as image from '../lib/image.js'
import KidApp from './KidApp.jsx'
import { renderAs, MAYA, LEO, MEMBERS, inst } from '../test-utils.jsx'

vi.mock('../api/index.js')
vi.mock('../lib/image.js')

const photo = () => new File(['x'], 'bed.jpg', { type: 'image/jpeg' })

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T20:00:00Z')) // Monday noon in LA
  api.ensureInstances.mockResolvedValue(null)
  api.listMembers.mockResolvedValue(MEMBERS)
  api.getBalances.mockResolvedValue({ maya: { stars: 5, available: 5, owedCents: 0 }, leo: { stars: 0, available: 0, owedCents: 0 } })
  api.subscribeFamily.mockReturnValue(() => {})
  api.listRewards.mockResolvedValue([])
  api.listRedemptions.mockResolvedValue([])
  api.listSubmissions.mockResolvedValue([])
  api.listChores.mockResolvedValue([])
  image.compressImage.mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }))
})
afterEach(() => vi.useRealTimers())

test('sending a photo submits the chore and shows it waiting on a parent', async () => {
  const bed = inst()
  api.listInstances.mockResolvedValue([bed])
  api.submitChore.mockResolvedValue('sub1')
  renderAs(MAYA, <KidApp />, { route: '/kid' })
  await userEvent.upload(await screen.findByLabelText('Send photo for Make bed'), photo())
  await waitFor(() => expect(api.submitChore).toHaveBeenCalled())
  const [instanceArg, blobArg, meArg] = api.submitChore.mock.calls[0]
  expect(instanceArg.id).toBe(bed.id)
  expect(blobArg).toBeInstanceOf(Blob)
  expect(meArg).toBe(MAYA)
  expect(await screen.findByText('Waiting on parent')).toBeInTheDocument()
})

test('a failed upload keeps the chore open with a retry message, and retry works', async () => {
  api.listInstances.mockResolvedValue([inst()])
  api.submitChore.mockRejectedValueOnce(new Error('upload_failed')).mockResolvedValueOnce('sub1')
  renderAs(MAYA, <KidApp />, { route: '/kid' })
  await userEvent.upload(await screen.findByLabelText('Send photo for Make bed'), photo())
  expect(await screen.findByText('Upload failed, try again')).toBeInTheDocument()
  await userEvent.upload(screen.getByLabelText('Send photo for Make bed'), photo())
  expect(await screen.findByText('Waiting on parent')).toBeInTheDocument()
  expect(screen.queryByText('Upload failed, try again')).not.toBeInTheDocument()
})

test('a shared chore someone else grabbed first shows who took it', async () => {
  api.listInstances.mockResolvedValue([inst({ title: 'Dishes', assignees: ['maya', 'leo'] })])
  api.submitChore.mockRejectedValue(new Error('already_taken:Maya'))
  renderAs(LEO, <KidApp />, { route: '/kid' })
  await userEvent.upload(await screen.findByLabelText('Send photo for Dishes'), photo())
  expect(await screen.findByText('Already taken by Maya')).toBeInTheDocument()
})

test('a shared chore claimed by a sibling is shown as taken and cannot be sent', async () => {
  api.listInstances.mockResolvedValue([inst({ title: 'Dishes', assignees: ['maya', 'leo'], status: 'pending', claimed_by: 'maya' })])
  renderAs(LEO, <KidApp />, { route: '/kid' })
  expect(await screen.findByText('Taken by Maya')).toBeInTheDocument()
  expect(screen.queryByLabelText('Send photo for Dishes')).not.toBeInTheDocument()
})

test("yesterday's chores can be viewed but not sent", async () => {
  api.listInstances.mockResolvedValue([inst({ day: '2026-11-29', status: 'missed' }), inst({ title: 'Teeth' })])
  renderAs(MAYA, <KidApp />, { route: '/kid' })
  await screen.findByLabelText('Send photo for Teeth')
  await userEvent.click(screen.getByRole('button', { name: /sun 29/i }))
  expect(await screen.findByText('Make bed')).toBeInTheDocument()
  expect(screen.getByText('Missed')).toBeInTheDocument()
  expect(screen.queryByLabelText(/send photo/i)).not.toBeInTheDocument()
})

test('a rejected chore shows the parent note', async () => {
  const bed = inst()
  api.listSubmissions.mockResolvedValue([{ id: 's1', instance_id: bed.id, kid_id: 'maya', status: 'rejected', note: 'Bed still messy', created_at: '2026-11-30T18:00:00Z' }])
  api.listInstances.mockResolvedValue([bed])
  renderAs(MAYA, <KidApp />, { route: '/kid' })
  expect(await screen.findByText(/Bed still messy/)).toBeInTheDocument()
})

test('rewards costing more than available stars are disabled', async () => {
  api.listInstances.mockResolvedValue([])
  api.listRewards.mockResolvedValue([
    { id: 'r1', title: 'Pick dinner', emoji: '🍕', stars: 4 },
    { id: 'r2', title: 'Movie night', emoji: '🎬', stars: 30 },
  ])
  renderAs(MAYA, <KidApp />, { route: '/kid/rewards' })
  const dinner = await screen.findByRole('button', { name: /get pick dinner/i })
  expect(dinner).toBeEnabled()
  expect(screen.getByRole('button', { name: /get movie night/i })).toBeDisabled()
  await userEvent.click(dinner)
  expect(api.requestRedemption).toHaveBeenCalledWith('reward', 'r1')
})

test('cash out shows the dollar amount and sends a cash request', async () => {
  api.listInstances.mockResolvedValue([])
  renderAs(MAYA, <KidApp />, { route: '/kid/rewards' })
  const amount = await screen.findByLabelText(/stars to cash out/i)
  await userEvent.clear(amount)
  await userEvent.type(amount, '5')
  expect(screen.getByText('= $0.50')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /cash out/i }))
  expect(api.requestRedemption).toHaveBeenCalledWith('cash', null, 5)
})

test('a future day this week shows its repeating chores as coming up, with no send button', async () => {
  api.listInstances.mockResolvedValue([inst()])
  api.listChores.mockResolvedValue([{ id: 'Make bed', title: 'Make bed', emoji: '🛏', stars: 2, time_of_day: null, repeat: 'daily',
    weekdays: null, due_date: null, starts_on: '2026-11-01', active: true, assignees: ['maya'] }])
  renderAs(MAYA, <KidApp />, { route: '/kid' })
  await screen.findByLabelText('Send photo for Make bed')
  await userEvent.click(screen.getByRole('button', { name: /thu 3/i }))
  expect(await screen.findByText('Make bed')).toBeInTheDocument()
  expect(screen.getByText('Coming up')).toBeInTheDocument()
  expect(screen.queryByLabelText(/send photo/i)).not.toBeInTheDocument()
})

test('next week can be viewed too', async () => {
  api.listInstances.mockResolvedValue([])
  api.listChores.mockResolvedValue([{ id: 'c9', title: 'Trash', emoji: '🗑', stars: 1, time_of_day: null, repeat: 'weekly',
    weekdays: [2], due_date: null, starts_on: '2026-11-01', active: true, assignees: ['maya'] }])
  renderAs(MAYA, <KidApp />, { route: '/kid' })
  await userEvent.click(await screen.findByRole('button', { name: /next week/i }))
  await userEvent.click(screen.getByRole('button', { name: /tue 8/i }))
  expect(await screen.findByText('Trash')).toBeInTheDocument()
  expect(screen.getByText('Coming up')).toBeInTheDocument()
  expect(api.listInstances).toHaveBeenCalledWith('2026-11-29', '2026-12-12')
})

test('a kid whose language is Spanish sees the screen in Spanish', async () => {
  const { I18nProvider } = await import('../i18n/index.jsx')
  api.listInstances.mockResolvedValue([inst({ status: 'pending', claimed_by: 'maya' })])
  const me = { ...MAYA, language: 'es' }
  renderAs(me, <I18nProvider me={me}><KidApp /></I18nProvider>, { route: '/kid' })
  expect(await screen.findByRole('heading', { name: '¡Hola Maya!' })).toBeInTheDocument()
  expect(await screen.findByText('Esperando a papá o mamá')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /premios/i })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /próxima semana/i })).toBeInTheDocument()
  expect(screen.getByText('Make bed')).toBeInTheDocument() // chore names stay as typed
})

test('a Spanish-speaking kid sees Spanish chore and reward names, falling back to English', async () => {
  const { I18nProvider } = await import('../i18n/index.jsx')
  api.listInstances.mockResolvedValue([inst({ title: 'Make bed', title_es: 'Tender la cama' }), inst({ title: 'Feed the dog' })])
  api.listRewards.mockResolvedValue([{ id: 'r1', title: 'Ice cream', title_es: 'Helado', emoji: '🍦', stars: 3 }])
  const me = { ...MAYA, language: 'es' }
  renderAs(me, <I18nProvider me={me}><KidApp /></I18nProvider>, { route: '/kid' })
  expect(await screen.findByText('Tender la cama')).toBeInTheDocument()
  expect(screen.getByLabelText('Enviar foto de Tender la cama')).toBeInTheDocument()
  expect(screen.getByText('Feed the dog')).toBeInTheDocument()
  expect(screen.queryByText('Make bed')).not.toBeInTheDocument()
})

test('an English-speaking kid still sees the English name', async () => {
  api.listInstances.mockResolvedValue([inst({ title: 'Make bed', title_es: 'Tender la cama' })])
  renderAs(MAYA, <KidApp />, { route: '/kid' })
  expect(await screen.findByText('Make bed')).toBeInTheDocument()
  expect(screen.queryByText('Tender la cama')).not.toBeInTheDocument()
})

describe('sharing photos to the kitchen screen', () => {
  beforeEach(() => {
    api.listInstances.mockResolvedValue([])
    api.listMyPhotos.mockResolvedValue([])
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
  })
  afterEach(() => {
    delete URL.createObjectURL
    delete URL.revokeObjectURL
    vi.restoreAllMocks()
  })

  test('choosing a photo shows a preview and Share sends it', async () => {
    api.sharePhoto.mockResolvedValue('p1')
    renderAs(MAYA, <KidApp />, { route: '/kid/photos' })
    const file = photo()
    await userEvent.upload(await screen.findByLabelText('Choose a photo'), file)
    expect(await screen.findByAltText('Photo to share')).toHaveAttribute('src', 'blob:preview')
    await userEvent.click(screen.getByRole('button', { name: 'Share' }))
    await waitFor(() => expect(api.sharePhoto).toHaveBeenCalledWith(file, MAYA))
    await waitFor(() => expect(screen.queryByAltText('Photo to share')).not.toBeInTheDocument())
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')
    expect(api.listMyPhotos.mock.calls.length).toBeGreaterThan(1)
  })

  test('my photos show Waiting, On the kitchen screen, and Not approved labels', async () => {
    api.listMyPhotos.mockResolvedValue([
      { id: 'a', status: 'pending', hidden: false, created_at: '2026-11-30T10:00:00Z', url: 'https://x/a.jpg' },
      { id: 'b', status: 'approved', hidden: false, created_at: '2026-11-29T10:00:00Z', url: 'https://x/b.jpg' },
      { id: 'c', status: 'declined', hidden: false, created_at: '2026-11-28T10:00:00Z', url: 'https://x/c.jpg' },
      { id: 'd', status: 'approved', hidden: true, created_at: '2026-11-27T10:00:00Z', url: null },
    ])
    renderAs(MAYA, <KidApp />, { route: '/kid/photos' })
    expect(await screen.findByText('Waiting')).toBeInTheDocument()
    expect(screen.getByText('On the kitchen screen')).toBeInTheDocument()
    expect(screen.getByText('Not approved')).toBeInTheDocument()
    expect(screen.getByText('Not on the screen right now')).toBeInTheDocument()
  })

  test('a waiting photo can be deleted, and an approved one cannot', async () => {
    api.listMyPhotos
      .mockResolvedValueOnce([
        { id: 'a', status: 'pending', hidden: false, created_at: '2026-11-30T10:00:00Z', url: 'https://x/a.jpg' },
        { id: 'b', status: 'approved', hidden: false, created_at: '2026-11-29T10:00:00Z', url: 'https://x/b.jpg' },
      ])
      .mockResolvedValue([{ id: 'b', status: 'approved', hidden: false, created_at: '2026-11-29T10:00:00Z', url: 'https://x/b.jpg' }])
    api.deletePhoto.mockResolvedValue(undefined)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderAs(MAYA, <KidApp />, { route: '/kid/photos' })
    expect(await screen.findAllByRole('button', { name: 'Delete' })).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(api.deletePhoto).toHaveBeenCalledWith('a'))
    await waitFor(() => expect(screen.queryByText('Waiting')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  })

  test('declining the delete confirmation keeps the photo', async () => {
    api.listMyPhotos.mockResolvedValue([{ id: 'a', status: 'pending', hidden: false, created_at: '2026-11-30T10:00:00Z', url: 'https://x/a.jpg' }])
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderAs(MAYA, <KidApp />, { route: '/kid/photos' })
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    expect(api.deletePhoto).not.toHaveBeenCalled()
  })

  test('an upload failure shows the friendly upload_failed message', async () => {
    api.sharePhoto.mockRejectedValue(new Error('upload_failed'))
    renderAs(MAYA, <KidApp />, { route: '/kid/photos' })
    await userEvent.upload(await screen.findByLabelText('Choose a photo'), photo())
    await userEvent.click(await screen.findByRole('button', { name: 'Share' }))
    expect(await screen.findByText('Upload failed, try again')).toBeInTheDocument()
    expect(screen.getByAltText('Photo to share')).toBeInTheDocument() // can retry
  })
})
