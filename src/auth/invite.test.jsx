import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import App from '../App.jsx'

vi.mock('../api/index.js')

const parentMe = { user_id: 'w1', family_id: 'f1', role: 'parent', display_name: 'Mom', family: { name: 'Chavez', timezone: 'America/Los_Angeles', cents_per_star: 10 } }

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  window.location.hash = ''
  api.onAuthChange.mockReturnValue(() => {})
  api.getSession.mockResolvedValue(null)
  api.getMe.mockResolvedValue(null)
})

test('opening an invite link while signed out goes to account creation with an invite note', async () => {
  window.location.hash = '#/join/ABCD2345'
  render(<App />)
  expect(await screen.findByRole('heading', { name: /create a parent account/i })).toBeInTheDocument()
  expect(screen.getByText(/you've been invited to join a family/i)).toBeInTheDocument()
})

test('after creating her account, she lands on the join screen with the code filled in', async () => {
  window.location.hash = '#/join/ABCD2345'
  api.signUpParent.mockImplementation(async () => {
    api.getSession.mockResolvedValue({ user: { id: 'w1' } })
    return { needsConfirmation: false }
  })
  render(<App />)
  await userEvent.type(await screen.findByLabelText('Email'), 'mom@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'secret123')
  await userEvent.click(screen.getByRole('button', { name: /create account/i }))
  await waitFor(() => expect(window.location.hash).toBe('#/join/ABCD2345'))
  expect(await screen.findByLabelText(/invite code/i)).toHaveValue('ABCD2345')
})

test('if she confirms her email first and signs in later, she still lands on the join screen', async () => {
  window.location.hash = '#/join/ABCD2345'
  const first = render(<App />)
  await screen.findByRole('heading', { name: /create a parent account/i })
  first.unmount()
  // Later: she opens the app from the confirmation email (the home page) and signs in.
  window.location.hash = '#/login'
  api.signInParent.mockImplementation(async () => { api.getSession.mockResolvedValue({ user: { id: 'w1' } }) })
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: /have an account\? sign in/i }))
  await userEvent.type(screen.getByLabelText('Email'), 'mom@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'secret123')
  await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
  await waitFor(() => expect(window.location.hash).toBe('#/join/ABCD2345'))
  expect(await screen.findByLabelText(/invite code/i)).toHaveValue('ABCD2345')
})

test('the invite is used once: after joining she goes to the parent screens, and it does not come back', async () => {
  window.location.hash = '#/join/ABCD2345'
  api.getSession.mockResolvedValue({ user: { id: 'w1' } })
  api.acceptInvite.mockImplementation(async () => { api.getMe.mockResolvedValue(parentMe) })
  const view = render(<App />)
  await userEvent.type(await screen.findByLabelText(/your name/i), 'Mom')
  await userEvent.click(screen.getByRole('button', { name: /join family/i }))
  expect(api.acceptInvite).toHaveBeenCalledWith('ABCD2345', 'Mom')
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/parent/))
  view.unmount()
  api.getMe.mockResolvedValue(null) // e.g. signed in on a fresh account later
  window.location.hash = ''
  render(<App />)
  expect(await screen.findByRole('link', { name: /start a new family/i })).toBeInTheDocument()
})
