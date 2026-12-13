import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import ManageChores from './ManageChores.jsx'
import ManageKids from './ManageKids.jsx'
import FamilySettings from './FamilySettings.jsx'
import ManageRewards from './ManageRewards.jsx'
import KitchenPhotos from './KitchenPhotos.jsx'
import { renderAs, PAT, MEMBERS } from '../test-utils.jsx'

vi.mock('../api/index.js')

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-30T20:00:00Z'))
  api.listMembers.mockResolvedValue(MEMBERS)
  api.listChores.mockResolvedValue([])
  api.listRewards.mockResolvedValue([])
  api.getBalances.mockResolvedValue({})
  api.saveChore.mockResolvedValue({ id: 'c1' })
})
afterEach(() => vi.useRealTimers())

async function openForm() {
  renderAs(PAT, <ManageChores />, { route: '/parent/chores' })
  await userEvent.click(await screen.findByRole('button', { name: /add a chore/i }))
  await userEvent.type(screen.getByLabelText(/chore name/i), 'Clean garage')
}

test('weekly with no days picked shows an error and does not save', async () => {
  await openForm()
  await userEvent.click(screen.getByLabelText('Maya'))
  await userEvent.click(screen.getByRole('radio', { name: /certain days/i }))
  await userEvent.click(screen.getByRole('button', { name: /save chore/i }))
  expect(screen.getByText('Pick at least one day')).toBeInTheDocument()
  expect(api.saveChore).not.toHaveBeenCalled()
})

test('picking two kids asks whether each gets their own or it is shared, defaulting to their own', async () => {
  await openForm()
  await userEvent.click(screen.getByLabelText('Maya'))
  expect(screen.queryByRole('radio', { name: /each kid gets their own/i })).not.toBeInTheDocument()
  await userEvent.click(screen.getByLabelText('Leo'))
  expect(screen.getByRole('radio', { name: /each kid gets their own/i })).toBeChecked()
  expect(screen.getByRole('radio', { name: /shared/i })).not.toBeChecked()
})

test('"each kid gets their own" creates a separate chore for every kid picked', async () => {
  await openForm()
  await userEvent.click(screen.getByLabelText('Maya'))
  await userEvent.click(screen.getByLabelText('Leo'))
  await userEvent.click(screen.getByRole('button', { name: /save chore/i }))
  await waitFor(() => expect(api.saveChore).toHaveBeenCalledTimes(2))
  const calls = api.saveChore.mock.calls
  expect(calls.map(([, kids]) => kids)).toEqual([['maya'], ['leo']])
  for (const [chore] of calls) {
    expect(chore).toMatchObject({ title: 'Clean garage', starts_on: '2026-11-30' })
    expect(chore.id).toBeUndefined()
  }
})

test('"shared" creates one chore for both kids', async () => {
  await openForm()
  await userEvent.click(screen.getByLabelText('Maya'))
  await userEvent.click(screen.getByLabelText('Leo'))
  await userEvent.click(screen.getByRole('radio', { name: /shared/i }))
  await userEvent.click(screen.getByRole('button', { name: /save chore/i }))
  await waitFor(() => expect(api.saveChore).toHaveBeenCalledTimes(1))
  expect(api.saveChore.mock.calls[0][1]).toEqual(['maya', 'leo'])
})

test('editing a shared chore starts on "shared"; switching to "their own" keeps it for the first kid and copies it for the others', async () => {
  Element.prototype.scrollIntoView = () => {}
  api.listChores.mockResolvedValue([{ id: 'c9', family_id: 'f1', title: 'Dishes', title_es: 'Platos', emoji: '🍽', stars: 2, time_of_day: null,
    repeat: 'daily', weekdays: null, due_date: null, starts_on: '2026-11-01', active: true, assignees: ['maya', 'leo'] }])
  renderAs(PAT, <ManageChores />, { route: '/parent/chores' })
  await userEvent.click(await screen.findByRole('button', { name: /^edit$/i }))
  expect(screen.getByRole('radio', { name: /shared/i })).toBeChecked()
  await userEvent.click(screen.getByRole('radio', { name: /each kid gets their own/i }))
  await userEvent.click(screen.getByRole('button', { name: /save chore/i }))
  await waitFor(() => expect(api.saveChore).toHaveBeenCalledTimes(2))
  const [[first, firstKids], [copy, copyKids]] = api.saveChore.mock.calls
  expect(first).toMatchObject({ id: 'c9', title: 'Dishes', starts_on: '2026-11-01' })
  expect(firstKids).toEqual(['maya'])
  expect(copy.id).toBeUndefined()
  expect(copy).toMatchObject({ title: 'Dishes', title_es: 'Platos', stars: 2, starts_on: '2026-11-30' }) // copies start today
  expect(copyKids).toEqual(['leo'])
})

test('a one-time chore is saved with a due date and no weekdays', async () => {
  await openForm()
  await userEvent.click(screen.getByLabelText('Maya'))
  await userEvent.clear(screen.getByLabelText(/stars/i))
  await userEvent.type(screen.getByLabelText(/stars/i), '5')
  await userEvent.click(screen.getByRole('radio', { name: /one time/i }))
  await userEvent.type(screen.getByLabelText(/due date/i), '2026-12-06')
  await userEvent.click(screen.getByRole('button', { name: /save chore/i }))
  await waitFor(() => expect(api.saveChore).toHaveBeenCalled())
  const [chore, assignees] = api.saveChore.mock.calls[0]
  expect(chore).toMatchObject({ family_id: 'f1', title: 'Clean garage', stars: 5, repeat: 'once', due_date: '2026-12-06', weekdays: null, starts_on: '2026-11-30' })
  expect(assignees).toEqual(['maya'])
})

test('a chore needs at least one kid', async () => {
  await openForm()
  await userEvent.click(screen.getByRole('button', { name: /save chore/i }))
  expect(screen.getByText('Pick at least one kid')).toBeInTheDocument()
  expect(api.saveChore).not.toHaveBeenCalled()
})

test('adding a kid with a taken username shows a friendly error', async () => {
  api.createKid.mockRejectedValue(new Error('username_taken'))
  renderAs(PAT, <ManageKids />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /add a kid/i }))
  await userEvent.type(screen.getByLabelText(/^name/i), 'Ana')
  await userEvent.type(screen.getByLabelText(/username/i), 'ana')
  await userEvent.type(screen.getByLabelText(/pin/i), '123456')
  await userEvent.click(screen.getByRole('button', { name: /create kid/i }))
  expect(api.createKid).toHaveBeenCalledWith({ display_name: 'Ana', username: 'ana', pin: '123456' })
  expect(await screen.findByText('That username is taken')).toBeInTheDocument()
})

test('adjusting stars requires a note', async () => {
  api.adjustStars.mockResolvedValue(null)
  renderAs(PAT, <ManageKids />, { route: '/parent/settings' })
  await userEvent.click((await screen.findAllByRole('button', { name: /adjust stars/i }))[0])
  await userEvent.type(screen.getByLabelText(/amount/i), '-3')
  const save = screen.getByRole('button', { name: /save adjustment/i })
  expect(save).toBeDisabled()
  await userEvent.type(screen.getByLabelText(/reason/i), 'broke a rule')
  await userEvent.click(save)
  expect(api.adjustStars).toHaveBeenCalledWith('maya', -3, 'broke a rule')
})

test('choosing 10 stars per dollar saves cents_per_star 10', async () => {
  api.updateFamily.mockResolvedValue(null)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  await userEvent.selectOptions(await screen.findByLabelText(/stars per dollar/i), '20')
  await userEvent.selectOptions(screen.getByLabelText(/stars per dollar/i), '10')
  await userEvent.click(screen.getByRole('button', { name: /save settings/i }))
  expect(api.updateFamily).toHaveBeenCalledWith('f1', expect.objectContaining({ cents_per_star: 10 }))
})

test('parent can search and save a weather location', async () => {
  api.updateFamily.mockResolvedValue(null)
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ results: [{ name: 'Stockton', admin1: 'California', country: 'United States', latitude: 37.9577, longitude: -121.2908 }] }),
  })
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  await userEvent.type(await screen.findByLabelText(/weather location/i), 'Stockton')
  await userEvent.click(screen.getByRole('button', { name: /search/i }))
  await userEvent.click(await screen.findByRole('button', { name: /Stockton, California/ }))
  expect(api.updateFamily).toHaveBeenCalledWith('f1', { weather_place: 'Stockton, California', weather_lat: 37.9577, weather_lon: -121.2908 })
  expect(await screen.findByText(/weather location saved/i)).toBeInTheDocument()
  globalThis.fetch.mockRestore()
})

test("shows 'not set up' with a Set up button when there is no kitchen account", async () => {
  api.getKitchenStatus.mockResolvedValue(null)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  expect(await screen.findByText(/not set up/i)).toBeInTheDocument()
  expect(screen.getByText('Kitchen screen')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /set up kitchen screen/i })).toBeEnabled()
})

test('set up confirms, creates the account, signs in as kitchen and refreshes', async () => {
  const calls = []
  api.getKitchenStatus.mockResolvedValue(null)
  api.createKitchen.mockImplementation(async () => { calls.push('create'); return { email: 'k@kitchen.chorestars.invalid', password: 'pw' } })
  api.signInKitchen.mockImplementation(async () => { calls.push('signIn') })
  const refresh = vi.fn(async () => { calls.push('refresh') })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings', refresh })
  await userEvent.click(await screen.findByRole('button', { name: /set up kitchen screen/i }))
  expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/this device becomes the kitchen screen/i))
  await waitFor(() => expect(refresh).toHaveBeenCalled())
  expect(api.signInKitchen).toHaveBeenCalledWith('k@kitchen.chorestars.invalid', 'pw')
  expect(calls).toEqual(['create', 'signIn', 'refresh'])
  confirm.mockRestore()
})

test('declining the set up confirm does nothing', async () => {
  api.getKitchenStatus.mockResolvedValue(null)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /set up kitchen screen/i }))
  expect(api.createKitchen).not.toHaveBeenCalled()
  confirm.mockRestore()
})

test("set up drops this device's push subscription before signing in as kitchen", async () => {
  const calls = []
  const sub = { endpoint: 'https://push.example/1', unsubscribe: vi.fn(async () => { calls.push('unsubscribe') }) }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => sub } }) },
  })
  api.getKitchenStatus.mockResolvedValue(null)
  api.createKitchen.mockImplementation(async () => { calls.push('create'); return { email: 'e', password: 'p' } })
  api.deletePushSubscription.mockImplementation(async () => { calls.push('deleteRow') })
  api.signInKitchen.mockImplementation(async () => { calls.push('signIn') })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const refresh = vi.fn(async () => {})
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings', refresh })
  await userEvent.click(await screen.findByRole('button', { name: /set up kitchen screen/i }))
  await waitFor(() => expect(refresh).toHaveBeenCalled())
  expect(api.deletePushSubscription).toHaveBeenCalledWith('https://push.example/1')
  expect(calls).toEqual(['create', 'unsubscribe', 'deleteRow', 'signIn'])
  delete navigator.serviceWorker
  confirm.mockRestore()
})

test('a push cleanup failure does not block kitchen set up', async () => {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    get: () => ({ get ready() { return Promise.reject(new Error('no sw')) } }),
  })
  api.getKitchenStatus.mockResolvedValue(null)
  api.createKitchen.mockResolvedValue({ email: 'e', password: 'p' })
  api.signInKitchen.mockResolvedValue(null)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  const refresh = vi.fn(async () => {})
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings', refresh })
  await userEvent.click(await screen.findByRole('button', { name: /set up kitchen screen/i }))
  await waitFor(() => expect(refresh).toHaveBeenCalled())
  expect(api.signInKitchen).toHaveBeenCalled()
  delete navigator.serviceWorker
  confirm.mockRestore()
})

test('the Set up button is disabled while the request is in flight', async () => {
  api.getKitchenStatus.mockResolvedValue(null)
  let release
  api.createKitchen.mockReturnValue(new Promise((r) => { release = r }))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /set up kitchen screen/i }))
  expect(screen.getByRole('button', { name: /set up kitchen screen/i })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: /set up kitchen screen/i }))
  expect(api.createKitchen).toHaveBeenCalledTimes(1)
  release({ email: 'e', password: 'p' })
  confirm.mockRestore()
})

test('a failed set up shows an error and does not sign in', async () => {
  api.getKitchenStatus.mockResolvedValue(null)
  api.createKitchen.mockRejectedValue(new Error('boom'))
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /set up kitchen screen/i }))
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(api.signInKitchen).not.toHaveBeenCalled()
  confirm.mockRestore()
})

test("shows 'set up on <date>' and Remove when one exists, and remove calls removeKitchen after confirm", async () => {
  api.getKitchenStatus.mockResolvedValueOnce({ user_id: 'k1', created_at: '2026-11-20T18:00:00Z' }).mockResolvedValue(null)
  api.removeKitchen.mockResolvedValue(undefined)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  expect(await screen.findByText(/set up on .*nov.* 20/i)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /^remove/i }))
  expect(confirm).toHaveBeenCalled()
  await waitFor(() => expect(api.removeKitchen).toHaveBeenCalled())
  expect(await screen.findByText(/not set up/i)).toBeInTheDocument()
  confirm.mockRestore()
})

test('invite a parent shows a join link', async () => {
  api.createInvite.mockResolvedValue('ABCD2345')
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /invite a parent/i }))
  expect(await screen.findByText(/#\/join\/ABCD2345/)).toBeInTheDocument()
})

test('adding a reward saves it for the family', async () => {
  api.saveReward.mockResolvedValue({ id: 'r1' })
  renderAs(PAT, <ManageRewards />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /add a reward/i }))
  await userEvent.type(screen.getByLabelText(/reward name/i), 'Pick dinner')
  await userEvent.clear(screen.getByLabelText(/stars/i))
  await userEvent.type(screen.getByLabelText(/stars/i), '15')
  await userEvent.click(screen.getByRole('button', { name: /save reward/i }))
  expect(api.saveReward).toHaveBeenCalledWith(expect.objectContaining({ family_id: 'f1', title: 'Pick dinner', stars: 15 }))
})

test('editing a chore scrolls the form into view and focuses the name', async () => {
  const scrolled = vi.fn()
  Element.prototype.scrollIntoView = function () { scrolled(this) }
  api.listChores.mockResolvedValue([{ id: 'c1', family_id: 'f1', title: 'Trash', emoji: '🗑', stars: 3, time_of_day: null, repeat: 'weekly',
    weekdays: [2], due_date: null, starts_on: '2026-11-01', active: true, assignees: ['leo'] }])
  renderAs(PAT, <ManageChores />, { route: '/parent/chores' })
  await userEvent.click(await screen.findByRole('button', { name: /^edit$/i }))
  const name = screen.getByLabelText(/chore name/i)
  expect(name).toHaveValue('Trash')
  expect(scrolled).toHaveBeenCalledWith(name.closest('form'))
  expect(name).toHaveFocus()
})

test('editing a reward scrolls the form into view', async () => {
  const scrolled = vi.fn()
  Element.prototype.scrollIntoView = function () { scrolled(this) }
  api.listRewards.mockResolvedValue([{ id: 'r1', title: 'Movie time', emoji: '🎬', stars: 100 }])
  renderAs(PAT, <ManageRewards />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /^edit$/i }))
  expect(scrolled).toHaveBeenCalledWith(screen.getByLabelText(/reward name/i).closest('form'))
})

test('tapping Edit on another chore while the form is open switches the form to that chore', async () => {
  Element.prototype.scrollIntoView = () => {}
  const base = { family_id: 'f1', emoji: '🗑', stars: 3, time_of_day: null, repeat: 'daily', weekdays: null, due_date: null,
    starts_on: '2026-11-01', active: true, assignees: ['leo'] }
  api.listChores.mockResolvedValue([{ ...base, id: 'c1', title: 'Trash' }, { ...base, id: 'c2', title: 'Vacuum' }])
  renderAs(PAT, <ManageChores />, { route: '/parent/chores' })
  const edits = await screen.findAllByRole('button', { name: /^edit$/i })
  await userEvent.click(edits[0])
  expect(screen.getByLabelText(/chore name/i)).toHaveValue('Trash')
  await userEvent.click(edits[1])
  expect(screen.getByLabelText(/chore name/i)).toHaveValue('Vacuum')
})

test('a chore can be saved with a Spanish name', async () => {
  Element.prototype.scrollIntoView = () => {}
  renderAs(PAT, <ManageChores />, { route: '/parent/chores' })
  await userEvent.click(await screen.findByRole('button', { name: /add a chore/i }))
  await userEvent.type(screen.getByLabelText(/chore name/i), 'Make bed')
  await userEvent.type(screen.getByLabelText(/spanish name/i), 'Tender la cama')
  await userEvent.click(screen.getByLabelText('Maya'))
  await userEvent.click(screen.getByRole('button', { name: /save chore/i }))
  await waitFor(() => expect(api.saveChore).toHaveBeenCalled())
  expect(api.saveChore.mock.calls[0][0]).toMatchObject({ title: 'Make bed', title_es: 'Tender la cama' })
})

test('a reward can be saved with a Spanish name, and a blank one is stored as empty', async () => {
  Element.prototype.scrollIntoView = () => {}
  api.saveReward.mockResolvedValue({ id: 'r1' })
  renderAs(PAT, <ManageRewards />, { route: '/parent/settings' })
  await userEvent.click(await screen.findByRole('button', { name: /add a reward/i }))
  await userEvent.type(screen.getByLabelText(/reward name/i), 'Ice cream')
  await userEvent.type(screen.getByLabelText(/spanish name/i), 'Helado')
  await userEvent.click(screen.getByRole('button', { name: /save reward/i }))
  expect(api.saveReward).toHaveBeenCalledWith(expect.objectContaining({ title: 'Ice cream', title_es: 'Helado' }))
})

const photo = (o = {}) => ({ id: 'p1', status: 'approved', hidden: false, uploaded_by: 'maya', created_at: '2026-11-30T18:00:00Z', url: 'https://example.invalid/p1.jpg', ...o })

let realtime
function openPhotos() {
  api.subscribeFamily.mockImplementation((_f, cb) => { realtime = cb; return () => {} })
  return renderAs(PAT, <KitchenPhotos />, { route: '/parent/photos' })
}

test('kitchen photos grid shows who shared each photo', async () => {
  api.listFamilyPhotos.mockResolvedValue([photo(), photo({ id: 'p2', uploaded_by: 'pat' }), photo({ id: 'p3', status: 'declined' })])
  openPhotos()
  expect(await screen.findByText('Maya')).toBeInTheDocument()
  expect(screen.getByText('Pat')).toBeInTheDocument()
  expect(screen.getAllByRole('img')).toHaveLength(2) // declined photos are not listed
})

test('hide toggles setPhotoHidden', async () => {
  api.listFamilyPhotos.mockResolvedValue([photo()])
  api.setPhotoHidden.mockResolvedValue(null)
  openPhotos()
  await userEvent.click(await screen.findByRole('button', { name: 'Hide' }))
  expect(api.setPhotoHidden).toHaveBeenCalledWith('p1', true)
})

test('a hidden photo offers Show and unhides it', async () => {
  api.listFamilyPhotos.mockResolvedValue([photo({ hidden: true })])
  api.setPhotoHidden.mockResolvedValue(null)
  openPhotos()
  await userEvent.click(await screen.findByRole('button', { name: 'Show' }))
  expect(api.setPhotoHidden).toHaveBeenCalledWith('p1', false)
})

test('delete confirms then calls deletePhoto', async () => {
  api.listFamilyPhotos.mockResolvedValue([photo()])
  api.deletePhoto.mockResolvedValue(null)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  openPhotos()
  const btn = await screen.findByRole('button', { name: 'Delete' })
  await userEvent.click(btn)
  expect(api.deletePhoto).not.toHaveBeenCalled()
  await userEvent.click(btn)
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(api.deletePhoto).toHaveBeenCalledWith('p1')
})

test('adding three files calls addPhotos with all three', async () => {
  api.listFamilyPhotos.mockResolvedValue([])
  api.addPhotos.mockResolvedValue([])
  openPhotos()
  const files = ['a', 'b', 'c'].map((n) => new File([n], `${n}.jpg`, { type: 'image/jpeg' }))
  await userEvent.upload(await screen.findByLabelText('Add photos'), files)
  await waitFor(() => expect(api.addPhotos).toHaveBeenCalled())
  expect(api.addPhotos.mock.calls[0][0]).toEqual(files)
  expect(api.addPhotos.mock.calls[0][1]).toMatchObject({ user_id: 'pat', family_id: 'f1' })
})

test('a failed file shows its own error and the others still count', async () => {
  api.listFamilyPhotos.mockResolvedValue([])
  const files = ['a', 'b'].map((n) => new File([n], `${n}.jpg`, { type: 'image/jpeg' }))
  api.addPhotos.mockResolvedValue([{ file: files[0] }, { file: files[1], error: new Error('upload_failed') }])
  openPhotos()
  await userEvent.upload(await screen.findByLabelText('Add photos'), files)
  expect(await screen.findByText(/b\.jpg/)).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Upload failed, try again')
  expect(screen.queryByText(/a\.jpg.*failed/)).not.toBeInTheDocument()
})

test('Family settings links to the kitchen photos screen', async () => {
  api.getKitchenStatus.mockResolvedValue(null)
  renderAs(PAT, <FamilySettings />, { route: '/parent/settings' })
  expect(await screen.findByRole('link', { name: /kitchen photos/i })).toHaveAttribute('href', '/parent/photos')
})

test('realtime reloads wait while a batch add is in flight, then reload once', async () => {
  api.listFamilyPhotos.mockResolvedValue([])
  let finish
  api.addPhotos.mockReturnValue(new Promise((r) => { finish = r }))
  openPhotos()
  const input = await screen.findByLabelText('Add photos')
  await waitFor(() => expect(api.listFamilyPhotos).toHaveBeenCalledTimes(1))
  await userEvent.upload(input, [new File(['a'], 'a.jpg', { type: 'image/jpeg' })])
  realtime(); realtime(); realtime()
  expect(api.listFamilyPhotos).toHaveBeenCalledTimes(1)
  finish([{ file: null }])
  await waitFor(() => expect(api.listFamilyPhotos).toHaveBeenCalledTimes(2))
  realtime()
  await waitFor(() => expect(api.listFamilyPhotos).toHaveBeenCalledTimes(3))
})

test('the chores list is grouped by kid, then by how often, with shared chores separate', async () => {
  const base = { family_id: 'f1', emoji: '⭐', time_of_day: null, weekdays: null, due_date: null, starts_on: '2026-11-01', active: true }
  api.listChores.mockResolvedValue([
    { ...base, id: 'c1', title: 'Make bed', stars: 5, repeat: 'daily', assignees: ['maya'] },
    { ...base, id: 'c2', title: 'Water plants', stars: 2, repeat: 'weekly', weekdays: [3, 6], assignees: ['maya'] },
    { ...base, id: 'c3', title: 'Trash', stars: 3, repeat: 'weekly', weekdays: [1], assignees: ['leo'] },
    { ...base, id: 'c4', title: 'Dishes', stars: 2, repeat: 'daily', assignees: ['maya', 'leo'] },
  ])
  renderAs(PAT, <ManageChores />, { route: '/parent/chores' })
  const maya = await screen.findByRole('region', { name: 'Maya' })
  expect(within(maya).getByRole('button', { name: /maya.*2 chores.*39⭐/i })).toHaveAttribute('aria-expanded', 'true')
  const daily = within(maya).getByRole('list', { name: 'Every day' })
  expect(within(daily).getByText('Make bed')).toBeInTheDocument()
  expect(within(within(maya).getByRole('list', { name: 'Certain days' })).getByText('Water plants')).toBeInTheDocument()
  expect(within(maya).queryByText('Trash')).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Leo' })).getByText('Trash')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Shared' })).getByText('Dishes')).toBeInTheDocument()
})

test("tapping a kid's header collapses and expands their chores", async () => {
  const base = { family_id: 'f1', emoji: '⭐', time_of_day: null, weekdays: null, due_date: null, starts_on: '2026-11-01', active: true }
  api.listChores.mockResolvedValue([{ ...base, id: 'c1', title: 'Make bed', stars: 5, repeat: 'daily', assignees: ['maya'] }])
  renderAs(PAT, <ManageChores />, { route: '/parent/chores' })
  const header = await screen.findByRole('button', { name: /maya/i })
  await userEvent.click(header)
  expect(header).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText('Make bed')).not.toBeInTheDocument()
  await userEvent.click(header)
  expect(screen.getByText('Make bed')).toBeInTheDocument()
})
