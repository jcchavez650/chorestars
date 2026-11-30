import { render, screen } from '@testing-library/react'
import App from './App.jsx'

test('renders the ChoreStars login screen when signed out', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: /chorestars/i })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /i'm a kid/i })).toBeInTheDocument()
})
