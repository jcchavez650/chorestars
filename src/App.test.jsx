import { act, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import * as api from './api/index.js'
import App from './App.jsx'

vi.mock('./api/index.js')

test('renders the ChoreStars login screen when signed out', async () => {
  window.location.hash = ''
  api.onAuthChange.mockReturnValue(() => {})
  api.getSession.mockResolvedValue(null)
  render(<App />)
  expect(await screen.findByRole('heading', { name: /chorestars/i })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /i'm a kid/i })).toBeInTheDocument()
})

test('a kitchen session lands on /kitchen and cannot open /parent', async () => {
  window.location.hash = ''
  api.onAuthChange.mockReturnValue(() => {})
  api.getSession.mockResolvedValue({ user: { id: 'kit' } })
  api.getMe.mockResolvedValue({
    user_id: 'kit', family_id: 'f1', role: 'kitchen', display_name: 'Kitchen', language: 'en',
    family: { name: 'Chavez', timezone: 'America/Los_Angeles', weather_lat: null, weather_lon: null },
  })
  api.listInstances.mockResolvedValue([])
  api.listMembers.mockResolvedValue([])
  api.listKitchenPhotos.mockResolvedValue([])
  api.subscribeFamily.mockReturnValue(() => {})
  render(<App />)
  expect(await screen.findByRole('button', { name: 'Exit' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/kitchen')
  await act(async () => { window.location.hash = '#/parent' })
  expect(await screen.findByRole('button', { name: 'Exit' })).toBeInTheDocument()
  expect(window.location.hash).toBe('#/kitchen')
})
