import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as api from '../api/index.js'
import { fetchForecast } from '../lib/weather.js'
import { groupForKitchen, isNight, msUntilLocalTime, photoOrder } from '../lib/kitchen.js'
import { localToday } from '../lib/time.js'
import { useAuth } from '../auth/AuthProvider.jsx'
import { LanguageToggle, useT } from '../i18n/index.jsx'
import Clock from './Clock.jsx'
import WeatherPanel from './WeatherPanel.jsx'
import ChoreCards from './ChoreCards.jsx'
import PhotoPanel from './PhotoPanel.jsx'
import ExitDialog from './ExitDialog.jsx'
import './kitchen.css'

const MINUTE = 60_000
const CHORES_EVERY = 5 * MINUTE
const WEATHER_EVERY = 30 * MINUTE
const PHOTOS_EVERY = 15 * MINUTE

/** The always-on, view-only kitchen display. `reload` is injectable so tests can observe the daily reload. */
export default function KitchenScreen({ reload = () => window.location.reload() }) {
  const { me } = useAuth()
  const { t } = useT()
  const tz = me.family.timezone
  const { weather_lat: lat, weather_lon: lon } = me.family
  const hasLocation = lat != null && lon != null

  const [now, setNow] = useState(() => new Date())
  const [data, setData] = useState(null) // { instances, members, today }
  const [offline, setOffline] = useState(false)
  const [weather, setWeather] = useState(null) // { forecast, at }
  const [weatherFailed, setWeatherFailed] = useState(false)
  const [photos, setPhotos] = useState([])
  const [exiting, setExiting] = useState(false)
  const failed = useRef({ chores: false, weather: false, photos: false })

  const loadChores = useCallback(async () => {
    const today = localToday(tz, new Date())
    try {
      const [instances, members] = await Promise.all([api.listInstances(today, today), api.listMembers()])
      setData({ instances, members, today })
      failed.current.chores = false
      setOffline(false)
    } catch {
      failed.current.chores = true
      setOffline(true)
    }
  }, [tz])

  const loadWeather = useCallback(async () => {
    try {
      setWeather({ forecast: await fetchForecast(lat, lon), at: Date.now() })
      failed.current.weather = false
      setWeatherFailed(false)
    } catch {
      failed.current.weather = true
      setWeatherFailed(true)
    }
  }, [lat, lon])

  const loadPhotos = useCallback(async () => {
    try {
      setPhotos(photoOrder(await api.listKitchenPhotos()))
      failed.current.photos = false
    } catch {
      failed.current.photos = true
    }
  }, [])

  // Clock tick: also drives night mode.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 5_000)
    return () => clearInterval(id)
  }, [])

  // Chores: on mount, every 5 min, at local midnight (plus a second of margin), and on realtime changes.
  useEffect(() => {
    loadChores()
    const id = setInterval(loadChores, CHORES_EVERY)
    let cancelled = false
    let timer
    const arm = () => {
      timer = setTimeout(async () => {
        await loadChores() // recomputes today before fetching
        if (!cancelled) arm()
      }, msUntilLocalTime(tz, 0, new Date()) + 1000)
    }
    arm()
    return () => { cancelled = true; clearInterval(id); clearTimeout(timer) }
  }, [tz, loadChores])

  useEffect(() => {
    if (!hasLocation) return undefined
    loadWeather()
    const id = setInterval(loadWeather, WEATHER_EVERY)
    return () => clearInterval(id)
  }, [hasLocation, loadWeather])

  useEffect(() => {
    loadPhotos()
    const id = setInterval(loadPhotos, PHOTOS_EVERY)
    return () => clearInterval(id)
  }, [loadPhotos])

  useEffect(() => api.subscribeFamily(me.family_id, (payload) => {
    if (payload?.table === 'family_photos') loadPhotos()
    else loadChores()
  }), [me.family_id, loadChores, loadPhotos])

  // Reload once a day at 03:00 to pick up new versions of the app, and after a reconnect if anything failed.
  useEffect(() => {
    const timer = setTimeout(reload, msUntilLocalTime(tz, 3, new Date()))
    const onOnline = () => { if (Object.values(failed.current).some(Boolean)) reload() }
    window.addEventListener('online', onOnline)
    return () => { clearTimeout(timer); window.removeEventListener('online', onOnline) }
  }, [tz, reload])

  // Keep the screen on where the browser allows it; errors just mean it may dim.
  useEffect(() => {
    let lock
    let gone = false
    const request = async () => {
      try {
        lock = await navigator.wakeLock?.request('screen')
        if (gone) lock?.release?.()
      } catch { /* not allowed right now */ }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') request() }
    request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', onVisible)
      try { lock?.release?.()?.catch?.(() => {}) } catch { /* already released */ }
    }
  }, [])

  const groups = useMemo(
    () => (data ? groupForKitchen(data.instances, data.members, data.today) : null),
    [data],
  )
  const night = isNight(tz, now)

  return (
    <main className={`kitchen${night ? ' night' : ''}`}>
      <div className="k-main">
        <header className="k-header">
          <Clock now={now} timezone={tz} />
          <WeatherPanel forecast={weather?.forecast} hasLocation={hasLocation}
            staleSince={weatherFailed && weather ? weather.at : null} nowMs={now.getTime()} />
        </header>
        {groups && <ChoreCards groups={groups} members={data.members} />}
      </div>
      <PhotoPanel photos={photos} paused={night} />
      {offline && <div className="k-offline" role="status">{t('kitchen.offline')}</div>}
      <div className="k-corner">
        <LanguageToggle />
        <button type="button" className="k-exit-link" onClick={() => setExiting(true)}>{t('kitchen.exit')}</button>
      </div>
      {exiting && <ExitDialog onClose={() => setExiting(false)} />}
    </main>
  )
}
