import { useCallback, useEffect, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import TabBar from '../components/TabBar.jsx'
import StarBadge from '../components/StarBadge.jsx'
import KidHome from './KidHome.jsx'
import Rewards from './Rewards.jsx'
import History from './History.jsx'
import SharePhotos from './SharePhotos.jsx'
import NotifyButton from '../components/NotifyButton.jsx'
import { LanguageToggle, useT } from '../i18n/index.jsx'
import { ThemePicker } from '../theme/index.jsx'

export default function KidApp() {
  const { me, refresh } = useAuth()
  const { t } = useT()
  const [names, setNames] = useState({})
  const [balance, setBalance] = useState(null)

  const loadBalance = useCallback(async () => {
    const all = await api.getBalances()
    setBalance(all?.[me.user_id] ?? { stars: 0, available: 0, owedCents: 0 })
  }, [me.user_id])

  useEffect(() => {
    ;(async () => {
      const m = await api.listMembers()
      setNames(Object.fromEntries((m ?? []).map((x) => [x.user_id, x.display_name])))
    })().catch(() => {})
    loadBalance().catch(() => {})
    const off = api.subscribeFamily(me.family_id, () => loadBalance().catch(() => {}))
    return () => off?.()
  }, [loadBalance, me.family_id])

  return (
    <main className="screen">
      <header className="topbar">
        <h1>{t('kid.hi', { name: me.display_name })}</h1>
        <StarBadge stars={balance?.stars ?? 0} />
      </header>
      <Routes>
        <Route index element={<KidHome me={me} names={names} onChanged={loadBalance} />} />
        <Route path="rewards" element={<Rewards me={me} balance={balance} onChanged={loadBalance} />} />
        <Route path="photos" element={<SharePhotos me={me} />} />
        <Route path="history" element={
          <>
            <History me={me} balance={balance} />
            <div style={{ marginTop: 16 }}><NotifyButton /></div>
            <div className="card stack" style={{ marginTop: 16 }}>
              <b>{t('theme.title')}</b>
              <p className="small muted">{t('theme.pickHint')}</p>
              <ThemePicker />
            </div>
            <div className="card stack" style={{ marginTop: 16 }}><LanguageToggle /></div>
            <button className="btn danger" style={{ marginTop: 24, width: '100%' }} onClick={async () => { await api.signOut(); await refresh() }}>{t('common.signOut')}</button>
          </>
        } />
      </Routes>
      <TabBar tabs={[
        { to: '/kid', label: t('nav.chores'), icon: '✅', end: true },
        { to: '/kid/rewards', label: t('nav.rewards'), icon: '🎁' },
        { to: '/kid/history', label: t('nav.me'), icon: '⭐' },
        { to: '/kid/photos', label: t('nav.photos'), icon: '📷' },
      ]} />
    </main>
  )
}
