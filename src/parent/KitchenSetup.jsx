import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { useT } from '../i18n/index.jsx'
import { disablePush } from '../lib/push.js'
import { ThemePicker } from '../theme/index.jsx'

// Turn this device into the kitchen screen, or remove the family's kitchen account.
export default function KitchenSetup() {
  const { me, refresh } = useAuth()
  const { t, locale } = useT()
  const navigate = useNavigate()
  const [status, setStatus] = useState(undefined) // undefined = loading, null = not set up
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    try {
      setStatus((await api.getKitchenStatus()) ?? null)
    } catch (err) {
      setError(friendly(err, t))
    }
  }
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function setUp() {
    if (busy || !window.confirm(t('kitchenSetup.confirmSetup'))) return
    setBusy(true)
    setError('')
    try {
      const { email, password } = await api.createKitchen() // credentials stay in this scope only
      // Parent notifications must not show up on the kitchen tablet.
      await disablePush({ remove: api.deletePushSubscription })
      await api.signInKitchen(email, password)
      await refresh()
      navigate('/')
    } catch (err) {
      setError(friendly(err, t))
      setBusy(false)
      load() // the account may exist even if sign-in failed
    }
  }

  async function pickKitchenTheme(theme) {
    setError('')
    const before = status
    setStatus({ ...status, theme }) // show it right away; put it back if saving fails
    try {
      await api.setKitchenTheme(status.user_id, theme)
    } catch (err) {
      setStatus(before)
      setError(friendly(err, t))
    }
  }

  async function remove() {
    if (busy || !window.confirm(t('kitchenSetup.confirmRemove'))) return
    setBusy(true)
    setError('')
    try {
      await api.removeKitchen()
      setStatus(null)
    } catch (err) {
      setError(friendly(err, t))
    }
    setBusy(false)
  }

  const date = status
    ? new Date(status.created_at).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: me.family.timezone })
    : ''

  return (
    <div className="card stack">
      <b>{t('kitchenSetup.title')}</b>
      <p className="small muted">{t('kitchenSetup.hint')}</p>
      {status === undefined ? null : status ? (
        <>
          <p className="small">{t('kitchenSetup.setUpOn', { date })}</p>
          <b className="small">{t('kitchenSetup.theme')}</b>
          <ThemePicker value={status.theme} onPick={pickKitchenTheme} />
          <button className="btn" disabled={busy} onClick={remove}>{t('kitchenSetup.remove')}</button>
        </>
      ) : (
        <>
          <p className="small">{t('kitchenSetup.notSetUp')}</p>
          <button className="btn" disabled={busy} onClick={setUp}>{t('kitchenSetup.setUp')}</button>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
