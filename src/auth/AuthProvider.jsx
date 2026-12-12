import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import * as api from '../api/index.js'

const AuthContext = createContext(null)
export const AuthContextForTests = AuthContext

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, session: null, me: null })

  const retryTimer = useRef(null)

  const refresh = useCallback(async () => {
    clearTimeout(retryTimer.current)
    const session = await api.getSession()
    if (!session) {
      setState({ loading: false, session: null, me: null })
      return
    }
    try {
      const me = await api.getMe()
      setState({ loading: false, session, me })
    } catch {
      // Signed in but the profile can't be fetched (network down): keep the session, don't fall back to Welcome, retry.
      setState((prev) => ({ loading: !prev.me, session, me: prev.me }))
      retryTimer.current = setTimeout(() => { refresh().catch(() => {}) }, 30_000)
    }
  }, [])

  useEffect(() => {
    refresh().catch(() => setState({ loading: false, session: null, me: null }))
    const off = api.onAuthChange(() => {
      refresh().catch(() => {})
    })
    return () => { off(); clearTimeout(retryTimer.current) }
  }, [refresh])

  return <AuthContext.Provider value={{ ...state, refresh }}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
