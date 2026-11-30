import { useCallback, useEffect, useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import TabBar from '../components/TabBar.jsx'
import Approvals from './Approvals.jsx'

export default function ParentApp() {
  const { me } = useAuth()
  const [waiting, setWaiting] = useState(0)

  const loadCount = useCallback(async () => {
    const [s, r] = await Promise.all([api.listPendingSubmissions(), api.listRedemptions({ status: 'pending' })])
    setWaiting((s?.length ?? 0) + (r?.length ?? 0))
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
      </Routes>
      <TabBar tabs={[
        { to: '/parent', label: 'Approvals', icon: '📥', badge: waiting, end: true },
        { to: '/parent/dashboard', label: 'Progress', icon: '📈' },
        { to: '/parent/chores', label: 'Chores', icon: '🧹' },
        { to: '/parent/settings', label: 'Family', icon: '⚙️' },
      ]} />
    </main>
  )
}
