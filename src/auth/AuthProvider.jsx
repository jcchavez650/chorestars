import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import * as api from '../api/index.js'

const AuthContext = createContext(null)
export const AuthContextForTests = AuthContext

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, session: null, me: null })

  const refresh = useCallback(async () => {
    const session = await api.getSession()
    const me = session ? await api.getMe() : null
    setState({ loading: false, session, me })
  }, [])

  useEffect(() => {
    refresh().catch(() => setState({ loading: false, session: null, me: null }))
    const off = api.onAuthChange(() => {
      refresh().catch(() => {})
    })
    return off
  }, [refresh])

  return <AuthContext.Provider value={{ ...state, refresh }}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
