import { useT } from '../i18n/index.jsx'

/** Big 12-hour time and the full date, both in the family's time zone. */
export default function Clock({ now, timezone }) {
  const { locale } = useT()
  const time = new Intl.DateTimeFormat(locale, { timeZone: timezone, hour: 'numeric', minute: '2-digit', hour12: true }).format(now)
  const date = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: 'long', month: 'long', day: 'numeric' }).format(now)
  return (
    <div className="k-clock">
      <div className="k-time">{time}</div>
      <div className="k-date">{date}</div>
    </div>
  )
}
