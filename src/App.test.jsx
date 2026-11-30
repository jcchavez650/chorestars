import { render, screen } from '@testing-library/react'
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
