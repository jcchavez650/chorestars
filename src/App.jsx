import { HashRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider.jsx'
import LoginParent from './auth/LoginParent.jsx'
import LoginKid from './auth/LoginKid.jsx'
import CreateFamily from './auth/CreateFamily.jsx'
import JoinFamily from './auth/JoinFamily.jsx'
import KidApp from './kid/KidApp.jsx'
import ParentApp from './parent/ParentApp.jsx'
import * as api from './api/index.js'

function Welcome() {
  return (
    <main className="screen center">
      <h1 className="logo">⭐ ChoreStars</h1>
      <p className="muted">Do chores. Earn stars. Get rewards.</p>
      <Link className="btn primary" to="/login">I'm a parent</Link>
      <Link className="btn" to="/kid-login">I'm a kid</Link>
    </main>
  )
}

function NoFamily() {
  const { refresh } = useAuth()
  return (
    <main className="screen center">
      <h1 className="logo">⭐ ChoreStars</h1>
      <p className="muted">You're signed in. Next, set up your family.</p>
      <Link className="btn primary" to="/create-family">Start a new family</Link>
      <Link className="btn" to="/join">Join with an invite</Link>
      <button className="btn danger" onClick={async () => { await api.signOut(); await refresh() }}>Sign out</button>
    </main>
  )
}

function Home() {
  const { session, me } = useAuth()
  if (!session) return <Welcome />
  if (!me) return <NoFamily />
  return <Navigate to={me.role === 'kid' ? '/kid' : '/parent'} replace />
}

/** Only lets the right role in; everyone else goes back to Home. */
function Guard({ role, children }) {
  const { session, me } = useAuth()
  const location = useLocation()
  if (!session || !me || me.role !== role) return <Navigate to="/" replace state={{ from: location.pathname }} />
  return children
}

function NeedsSession({ children }) {
  const { session } = useAuth()
  return session ? children : <Navigate to="/login" replace />
}

function Routed() {
  const { loading } = useAuth()
  if (loading) return <main className="screen center"><p className="muted">Loading…</p></main>
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<LoginParent />} />
      <Route path="/kid-login" element={<LoginKid />} />
      <Route path="/create-family" element={<NeedsSession><CreateFamily /></NeedsSession>} />
      <Route path="/join" element={<NeedsSession><JoinFamily /></NeedsSession>} />
      <Route path="/join/:code" element={<NeedsSession><JoinFamily /></NeedsSession>} />
      <Route path="/kid/*" element={<Guard role="kid"><KidApp /></Guard>} />
      <Route path="/parent/*" element={<Guard role="parent"><ParentApp /></Guard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Routed />
      </AuthProvider>
    </HashRouter>
  )
}
