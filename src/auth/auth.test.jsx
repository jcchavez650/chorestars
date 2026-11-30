import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import * as api from '../api/index.js'
import App from '../App.jsx'

vi.mock('../api/index.js')

const kidMe = { user_id: 'k1', family_id: 'f1', role: 'kid', display_name: 'Maya', family: { name: 'Chavez', timezone: 'America/Los_Angeles', cents_per_star: 10 } }

beforeEach(() => {
  vi.resetAllMocks()
  window.location.hash = ''
  api.onAuthChange.mockReturnValue(() => {})
  api.getSession.mockResolvedValue(null)
  api.getMe.mockResolvedValue(null)
})

test('kid login signs in with username and PIN and lands on the kid area', async () => {
  window.location.hash = '#/kid-login'
  api.signInKid.mockImplementation(async () => {
    api.getSession.mockResolvedValue({ user: { id: 'k1' } })
    api.getMe.mockResolvedValue(kidMe)
  })
  render(<App />)
  await userEvent.type(await screen.findByLabelText(/username/i), 'Maya')
  await userEvent.type(screen.getByLabelText(/pin/i), '123456')
  await userEvent.click(screen.getByRole('button', { name: /let's go/i }))
  expect(api.signInKid).toHaveBeenCalledWith('maya', '123456')
  await waitFor(() => expect(window.location.hash).toBe('#/kid'))
})

test('a wrong PIN shows a friendly error', async () => {
  window.location.hash = '#/kid-login'
  api.signInKid.mockRejectedValue(new Error('invalid_login'))
  render(<App />)
  await userEvent.type(await screen.findByLabelText(/username/i), 'maya')
  await userEvent.type(screen.getByLabelText(/pin/i), '000000')
  await userEvent.click(screen.getByRole('button', { name: /let's go/i }))
  expect(await screen.findByText('Wrong username or PIN')).toBeInTheDocument()
})

test('a signed-in user with no family sees create and join choices', async () => {
  api.getSession.mockResolvedValue({ user: { id: 'u1' } })
  render(<App />)
  expect(await screen.findByRole('link', { name: /start a new family/i })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /join with an invite/i })).toBeInTheDocument()
})

test('an invalid family code shows a friendly error', async () => {
  window.location.hash = '#/create-family'
  api.getSession.mockResolvedValue({ user: { id: 'u1' } })
  api.createFamily.mockRejectedValue(new Error('invalid_code'))
  render(<App />)
  await userEvent.type(await screen.findByLabelText(/family code/i), 'NOPE')
  await userEvent.type(screen.getByLabelText(/family name/i), 'Chavez')
  await userEvent.type(screen.getByLabelText(/your name/i), 'JC')
  await userEvent.click(screen.getByRole('button', { name: /create family/i }))
  expect(await screen.findByText("That family code isn't valid.")).toBeInTheDocument()
})

test('a parent is sent to the parent area', async () => {
  api.getSession.mockResolvedValue({ user: { id: 'p1' } })
  api.getMe.mockResolvedValue({ ...kidMe, role: 'parent', display_name: 'JC' })
  render(<App />)
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/parent/))
})
