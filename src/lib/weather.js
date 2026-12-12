// Open-Meteo: place search and a two-day forecast. No API key needed.

// WMO weather codes grouped into the labels we show. Labels are i18n keys.
const GROUPS = [
  { codes: [0], icon: '☀️', label: 'weather.clear' },
  { codes: [1, 2], icon: '⛅', label: 'weather.partlyCloudy' },
  { codes: [3], icon: '☁️', label: 'weather.cloudy' },
  { codes: [45, 48], icon: '🌫️', label: 'weather.fog' },
  { codes: [51, 53, 55, 56, 57], icon: '🌦️', label: 'weather.drizzle' },
  { codes: [61, 63, 65, 66, 67, 80, 81, 82], icon: '🌧️', label: 'weather.rain' },
  { codes: [71, 73, 75, 77, 85, 86], icon: '❄️', label: 'weather.snow' },
  { codes: [95, 96, 99], icon: '⛈️', label: 'weather.thunder' },
]
const UNKNOWN = { icon: '🌡️', label: 'weather.unknown' }

export function weatherIcon(code) {
  const g = GROUPS.find((x) => x.codes.includes(code))
  return g ? { icon: g.icon, label: g.label } : { ...UNKNOWN }
}

async function getJson(url, fetchFn) {
  const res = await fetchFn(url)
  if (!res.ok) throw new Error(`Weather request failed (${res.status})`)
  return res.json()
}

export async function searchPlaces(name, fetchFn = fetch) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=5&language=en&format=json`
  const body = await getJson(url, fetchFn)
  return body.results ?? []
}

export async function fetchForecast(lat, lon, fetchFn = fetch) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&forecast_days=2`
  const { daily: d } = await getJson(url, fetchFn)
  const day = (i) => ({
    code: d.weather_code[i],
    high: Math.round(d.temperature_2m_max[i]),
    low: Math.round(d.temperature_2m_min[i]),
    rain: d.precipitation_probability_max[i],
    ...weatherIcon(d.weather_code[i]),
  })
  return { today: day(0), tomorrow: day(1) }
}
