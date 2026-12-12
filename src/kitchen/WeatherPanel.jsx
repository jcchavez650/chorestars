import { useT } from '../i18n/index.jsx'

function Day({ heading, day }) {
  const { t } = useT()
  return (
    <div className="k-day">
      <div className="k-day-head">{heading}</div>
      <div className="k-day-body">
        <span className="k-icon" aria-hidden="true">{day.icon}</span>
        <span className="k-temps">{day.high}°/{day.low}°</span>
      </div>
      <div className="k-day-note">
        <span>{t(day.label)}</span>
        {day.rain != null && <span className="k-rain">{t('kitchen.rain', { n: day.rain })}</span>}
      </div>
    </div>
  )
}

/** Today and tomorrow. staleSince (ms) is set while the last refresh failed, so the old forecast carries an age note. */
export default function WeatherPanel({ forecast, hasLocation, staleSince, nowMs }) {
  const { t } = useT()
  if (!hasLocation) return <p className="k-weather-hint">{t('kitchen.setWeather')}</p>
  if (!forecast) return <div className="k-weather" />
  let age = null
  if (staleSince != null) {
    const min = Math.max(1, Math.round((nowMs - staleSince) / 60_000))
    age = min < 60 ? t('kitchen.updatedMin', { n: min }) : t('kitchen.updatedHr', { n: Math.round(min / 60) })
  }
  return (
    <div className="k-weather">
      <Day heading={t('kitchen.today')} day={forecast.today} />
      <Day heading={t('kitchen.tomorrow')} day={forecast.tomorrow} />
      {age && <div className="k-stale">{age}</div>}
    </div>
  )
}
