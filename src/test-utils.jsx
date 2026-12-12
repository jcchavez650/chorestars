import { render } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { AuthContextForTests } from './auth/AuthProvider.jsx'

export const FAMILY = { name: 'Chavez', timezone: 'America/Los_Angeles', cents_per_star: 10 }
export const MAYA = { user_id: 'maya', family_id: 'f1', role: 'kid', display_name: 'Maya', family: FAMILY }
export const LEO = { user_id: 'leo', family_id: 'f1', role: 'kid', display_name: 'Leo', family: FAMILY }
export const PAT = { user_id: 'pat', family_id: 'f1', role: 'parent', display_name: 'Pat', family: FAMILY }
export const MEMBERS = [PAT, MAYA, LEO].map(({ user_id, role, display_name }) => ({ user_id, role, display_name }))

/** Render ui as if mounted at /<first segment>/* in the app (e.g. /kid/*), signed in as `me`. */
export function renderAs(me, ui, { route = '/', refresh = async () => {} } = {}) {
  const base = route.split('/')[1]
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthContextForTests.Provider value={{ loading: false, session: { user: { id: me.user_id } }, me, refresh }}>
        <Routes><Route path={base ? `/${base}/*` : '/*'} element={ui} /></Routes>
      </AuthContextForTests.Provider>
    </MemoryRouter>,
  )
}

let n = 0
export function inst(overrides = {}) {
  return {
    id: `i${n++}`, chore_id: overrides.title ?? 'Make bed', family_id: 'f1', title: 'Make bed', emoji: '🛏', stars: 2,
    day: '2026-11-30', window_start: overrides.day ?? '2026-11-30', status: 'open', claimed_by: null,
    recurring: true, assignees: ['maya'], time_of_day: null, ...overrides,
  }
}
