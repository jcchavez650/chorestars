import { HashRouter, Routes, Route, Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider.jsx'
import LoginParent from './auth/LoginParent.jsx'
import LoginKid from './auth/LoginKid.jsx'
import CreateFamily from './auth/CreateFamily.jsx'
import JoinFamily from './auth/JoinFamily.jsx'
import KidApp from './kid/KidApp.jsx'
import ParentApp from './parent/ParentApp.jsx'
import KitchenScreen from './kitchen/KitchenScreen.jsx'
import * as api from './api/index.js'
import { I18nProvider, LanguageToggle, useT } from './i18n/index.jsx'
import { ThemeProvider } from './theme/index.jsx'
import { savePendingInvite, readPendingInvite } from './lib/pendingInvite.js'

function Welcome() {
  const { t } = useT()
  return (
    <main className="screen center">
      <h1 className="logo">⭐ ChoreStars</h1>
      <p className="muted">{t('app.tagline')}</p>
      <Link className="btn primary" to="/login">{t('app.imParent')}</Link>
      <Link className="btn" to="/kid-login">{t('app.imKid')}</Link>
      <LanguageToggle />
    </main>
  )
}

function NoFamily() {
  const { refresh } = useAuth()
  const { t } = useT()
  return (
    <main className="screen center">
      <h1 className="logo">⭐ ChoreStars</h1>
      <p className="muted">{t('app.signedInNext')}</p>
      <Link className="btn primary" to="/create-family">{t('app.startFamily')}</Link>
      <Link className="btn" to="/join">{t('app.joinInvite')}</Link>
      <button className="btn danger" onClick={async () => { await api.signOut(); await refresh() }}>{t('common.signOut')}</button>
      <LanguageToggle />
    </main>
  )
}

function Home() {
  const { session, me } = useAuth()
  if (!session) return <Welcome />
  if (!me) {
    // Signed in from an invite link: go finish joining (the join screen clears the reminder).
    const invite = readPendingInvite()
    return invite ? <Navigate to={`/join/${invite}`} replace /> : <NoFamily />
  }
  return <Navigate to={me.role === 'kid' ? '/kid' : me.role === 'kitchen' ? '/kitchen' : '/parent'} replace />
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

/** An invite link opened while signed out: remember the code, then sign up or sign in first. */
function InviteRoute() {
  const { session } = useAuth()
  const { code } = useParams()
  if (session) return <JoinFamily />
  savePendingInvite(code)
  return <Navigate to="/login" replace />
}

function Routed() {
  const { loading } = useAuth()
  const { t } = useT()
  if (loading) return <main className="screen center"><p className="muted">{t('common.loading')}</p></main>
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<LoginParent />} />
      <Route path="/kid-login" element={<LoginKid />} />
      <Route path="/create-family" element={<NeedsSession><CreateFamily /></NeedsSession>} />
      <Route path="/join" element={<NeedsSession><JoinFamily /></NeedsSession>} />
      <Route path="/join/:code" element={<InviteRoute />} />
      <Route path="/kid/*" element={<Guard role="kid"><KidApp /></Guard>} />
      <Route path="/parent/*" element={<Guard role="parent"><ParentApp /></Guard>} />
      <Route path="/kitchen" element={<Guard role="kitchen"><KitchenScreen /></Guard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

/** Language follows the signed-in person; their choice is saved to their account. */
function WithLanguage({ children }) {
  const { me, refresh } = useAuth()
  const save = async (lang) => {
    await api.setMyLanguage(lang)
    await refresh()
  }
  const saveTheme = async (theme) => {
    await api.setMyTheme(theme)
    await refresh()
  }
  return (
    <I18nProvider me={me} saveLanguage={save}>
      <ThemeProvider me={me} saveTheme={saveTheme}>{children}</ThemeProvider>
    </I18nProvider>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <WithLanguage>
          <Routed />
        </WithLanguage>
      </AuthProvider>
    </HashRouter>
  )
}
