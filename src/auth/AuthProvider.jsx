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
    } catch (err) {
      const offline = err?.message === 'network' || (typeof navigator !== 'undefined' && navigator.onLine === false)
      if (!offline) {
        setState({ loading: false, session: null, me: null })
        return
      }
      // Signed in but the network is down: keep the session, don't fall back to Welcome, retry.
      // The previous profile is reused only if it belongs to this same user.
      setState((prev) => {
        const me = prev.session?.user?.id === session.user.id ? prev.me : null
        return { loading: !me, session, me }
      })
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
