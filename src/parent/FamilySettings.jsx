import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import WeatherLocation from './WeatherLocation.jsx'
import KitchenSetup from './KitchenSetup.jsx'
import NotifyButton from '../components/NotifyButton.jsx'
import { useT } from '../i18n/index.jsx'

// Stars per dollar choices that divide 100 cents evenly.
const RATES = [1, 2, 4, 5, 10, 20, 25, 50, 100]

function timezones() {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return ['America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York']
  }
}

export default function FamilySettings({ extra }) {
  const { me, refresh } = useAuth()
  const { t } = useT()
  const fam = me.family
  const [name, setName] = useState(fam.name)
  const [tz, setTz] = useState(fam.timezone)
  const [perDollar, setPerDollar] = useState(String(100 / fam.cents_per_star))
  const [invite, setInvite] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  async function save(e) {
    e.preventDefault()
    setError('')
    setMsg('')
    try {
      await api.updateFamily(me.family_id, { name: name.trim() || fam.name, timezone: tz, cents_per_star: 100 / Number(perDollar) })
      await refresh()
      setMsg(t('family.saved'))
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  async function makeInvite() {
    setError('')
    try {
      const code = await api.createInvite()
      const base = `${window.location.origin}${window.location.pathname}`
      setInvite(`${base}#/join/${code}`)
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  const zones = timezones()

  return (
    <div className="stack">
      <h2>{t('family.title')}</h2>
      <form className="card stack" onSubmit={save}>
        <label>{t('family.name')}
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>{t('family.tz')}
          <select value={tz} onChange={(e) => setTz(e.target.value)}>
            {!zones.includes(tz) && <option value={tz}>{tz}</option>}
            {zones.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
          </select>
        </label>
        <label>{t('family.rate')}
          <select value={perDollar} onChange={(e) => setPerDollar(e.target.value)}>
            {RATES.map((r) => <option key={r} value={String(r)}>{t('family.rateOption', { n: r })}</option>)}
          </select>
        </label>
        {msg && <p className="small banner">{msg}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary">{t('family.save')}</button>
      </form>
      <WeatherLocation />
      <KitchenSetup />
      <div className="card stack">
        <b>{t('kitchenPhotos.title')}</b>
        <p className="small muted">{t('kitchenPhotos.linkHint')}</p>
        <Link className="btn" to="/parent/photos">{t('kitchenPhotos.link')}</Link>
      </div>
      <div className="card stack">
        <b>{t('family.addParent')}</b>
        <p className="small muted">{t('family.inviteHint')}</p>
        {invite ? <code style={{ wordBreak: 'break-all' }}>{invite}</code> : <button className="btn" onClick={makeInvite}>{t('family.invite')}</button>}
      </div>
      <NotifyButton />
      {extra}
    </div>
  )
}
