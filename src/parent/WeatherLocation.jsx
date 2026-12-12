import { useState } from 'react'
import * as api from '../api/index.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { friendly } from '../lib/errors.js'
import { searchPlaces } from '../lib/weather.js'
import { useT } from '../i18n/index.jsx'

// Pick the town the kitchen screen shows weather for. Saves as soon as a result is chosen.
export default function WeatherLocation() {
  const { me, refresh } = useAuth()
  const { t } = useT()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  async function search() {
    setError('')
    setMsg('')
    if (!query.trim()) return
    try {
      setResults(await searchPlaces(query.trim()))
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  async function pick(p) {
    setError('')
    try {
      await api.updateFamily(me.family_id, {
        weather_place: [p.name, p.admin1].filter(Boolean).join(', '),
        weather_lat: p.latitude,
        weather_lon: p.longitude,
      })
      await refresh()
      setResults(null)
      setQuery('')
      setMsg(t('weather.saved'))
    } catch (err) {
      setError(friendly(err, t))
    }
  }

  return (
    <div className="card stack">
      <label>{t('weather.location')}
        <input
          value={query}
          placeholder={me.family.weather_place || t('weather.placeholder')}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
        />
      </label>
      <p className="small muted">
        {me.family.weather_place ? t('weather.current', { place: me.family.weather_place }) : t('weather.none')}
      </p>
      <button type="button" className="btn" onClick={search}>{t('weather.search')}</button>
      {results && results.length === 0 && <p className="small muted">{t('weather.noResults')}</p>}
      {results && results.map((p) => (
        <button type="button" className="btn" key={`${p.latitude},${p.longitude}`} onClick={() => pick(p)}>
          {[p.name, p.admin1].filter(Boolean).join(', ')}{p.country ? ` (${p.country})` : ''}
        </button>
      ))}
      {msg && <p className="small banner">{msg}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
