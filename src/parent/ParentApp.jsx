import { useCallback, useEffect, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import TabBar from '../components/TabBar.jsx'
import { LanguageToggle, useT } from '../i18n/index.jsx'
import { ThemePicker } from '../theme/index.jsx'
import Approvals from './Approvals.jsx'
import ManageChores from './ManageChores.jsx'
import ManageKids from './ManageKids.jsx'
import ManageRewards from './ManageRewards.jsx'
import FamilySettings from './FamilySettings.jsx'
import Dashboard from './Dashboard.jsx'
import KitchenPhotos from './KitchenPhotos.jsx'

export default function ParentApp() {
  const { me, refresh } = useAuth()
  const { t } = useT()
  const [waiting, setWaiting] = useState(0)

  const loadCount = useCallback(async () => {
    const [s, r, p] = await Promise.all([
      api.listPendingSubmissions(),
      api.listRedemptions({ status: 'pending' }),
      Promise.resolve(api.countPendingPhotos()).catch(() => 0),
    ])
    setWaiting((s?.length ?? 0) + (r?.length ?? 0) + (p ?? 0))
  }, [])

  useEffect(() => {
    loadCount().catch(() => {})
    const off = api.subscribeFamily(me.family_id, () => loadCount().catch(() => {}))
    return () => off?.()
  }, [loadCount, me.family_id])

  return (
    <main className="screen">
      <header className="topbar">
        <h1>⭐ {me.family.name}</h1>
      </header>
      <Routes>
        <Route index element={<Approvals />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="chores" element={<ManageChores />} />
        <Route path="photos" element={<KitchenPhotos />} />
        <Route path="settings" element={
          <div className="stack">
            <ManageKids />
            <ManageRewards />
            <FamilySettings />
            <div className="card stack">
              <b>{t('theme.title')}</b>
              <p className="small muted">{t('theme.pickHint')}</p>
              <ThemePicker />
            </div>
            <div className="card stack"><LanguageToggle /></div>
            <button className="btn danger" onClick={async () => { await api.signOut(); await refresh() }}>{t('common.signOut')}</button>
          </div>
        } />
      </Routes>
      <TabBar tabs={[
        { to: '/parent', label: t('nav.approvals'), icon: '📥', badge: waiting, end: true },
        { to: '/parent/dashboard', label: t('nav.progress'), icon: '📈' },
        { to: '/parent/chores', label: t('nav.chores'), icon: '🧹' },
        { to: '/parent/settings', label: t('nav.family'), icon: '⚙️' },
      ]} />
    </main>
  )
}
