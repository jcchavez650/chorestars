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
// Realtime can't deliver a photo that a parent just hid (the new row fails the kitchen's RLS), so poll every minute.
const PHOTOS_EVERY = MINUTE
const PHOTOS_DEBOUNCE = 1_500

/** The always-on, view-only kitchen display. `reload` is injectable so tests can observe the daily reload. */
const defaultReload = () => window.location.reload()

export default function KitchenScreen({ reload = defaultReload }) {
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
  const reloadPending = useRef(false)
  const offlineRef = useRef(false)

  const loadChores = useCallback(async () => {
    const today = localToday(tz, new Date())
    try {
      const [instances, members] = await Promise.all([api.listInstances(today, today), api.listMembers()])
      setData({ instances, members, today })
      setOffline(false)
      if (reloadPending.current && navigator.onLine) reload() // the 03:00 reload waited for a working connection
    } catch {
      setOffline(true)
    }
  }, [tz, reload])

  const loadWeather = useCallback(async () => {
    try {
      setWeather({ forecast: await fetchForecast(lat, lon), at: Date.now() })
      setWeatherFailed(false)
    } catch {
      setWeatherFailed(true)
    }
  }, [lat, lon])

  const loadPhotos = useCallback(async () => {
    try {
      setPhotos(photoOrder(await api.listKitchenPhotos()))
    } catch {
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

  useEffect(() => {
    let photoTimer
    const off = api.subscribeFamily(me.family_id, (payload) => {
      if (payload?.table === 'family_photos') {
        clearTimeout(photoTimer) // a burst of changes becomes one reload
        photoTimer = setTimeout(loadPhotos, PHOTOS_DEBOUNCE)
      } else loadChores()
    })
    return () => { off?.(); clearTimeout(photoTimer) }
  }, [me.family_id, loadChores, loadPhotos])

  // Reload once a day at 03:00 to pick up new versions of the app. Only when the connection works and the last
  // chores fetch succeeded; otherwise wait for the next successful fetch (a reload offline could not sign back in).
  useEffect(() => {
    const timer = setTimeout(() => {
      if (navigator.onLine && !offlineRef.current) reload()
      else reloadPending.current = true
    }, msUntilLocalTime(tz, 3, new Date()))
    return () => clearTimeout(timer)
  }, [tz, reload])

  // Coming back online: fetch again instead of reloading (the network is often not usable yet).
  useEffect(() => {
    const onOnline = () => {
      loadChores()
      if (hasLocation) loadWeather()
      loadPhotos()
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [hasLocation, loadChores, loadWeather, loadPhotos])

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
  offlineRef.current = offline
  const night = isNight(tz, now)

  return (
    <main className={`kitchen${night ? ' night' : ''}`}>
      <div className="k-main">
        <header className="k-header">
          <Clock now={now} timezone={tz} />
          {!night && (
            <WeatherPanel forecast={weather?.forecast} hasLocation={hasLocation}
              staleSince={weatherFailed && weather ? weather.at : null} nowMs={now.getTime()} />
          )}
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
