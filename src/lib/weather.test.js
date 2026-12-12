import { vi } from 'vitest'
import { fetchForecast, searchPlaces, weatherIcon } from './weather.js'

const okJson = (body) => vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body })

test('fetchForecast parses two days', async () => {
  const fetchFn = okJson({
    daily: {
      weather_code: [0, 61],
      temperature_2m_max: [61.4, 55.2],
      temperature_2m_min: [42.1, 43.6],
      precipitation_probability_max: [10, 70],
    },
  })
  const f = await fetchForecast(37.9577, -121.2908, fetchFn)
  expect(fetchFn).toHaveBeenCalledWith(
    'https://api.open-meteo.com/v1/forecast?latitude=37.9577&longitude=-121.2908&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&forecast_days=2',
  )
  expect(f.today).toEqual({ code: 0, high: 61, low: 42, rain: 10, icon: weatherIcon(0).icon, label: 'weather.clear' })
  expect(f.tomorrow).toMatchObject({ code: 61, high: 55, low: 44, rain: 70, label: 'weather.rain' })
})

test('fetchForecast throws on non-200', async () => {
  const fetchFn = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
  await expect(fetchForecast(1, 2, fetchFn)).rejects.toThrow(/500/)
})

test('weatherIcon maps 0, 2, 3, 45, 61, 71, 95 and falls back for unknown codes', () => {
  expect(weatherIcon(0).label).toBe('weather.clear')
  expect(weatherIcon(2).label).toBe('weather.partlyCloudy')
  expect(weatherIcon(3).label).toBe('weather.cloudy')
  expect(weatherIcon(45).label).toBe('weather.fog')
  expect(weatherIcon(61).label).toBe('weather.rain')
  expect(weatherIcon(71).label).toBe('weather.snow')
  expect(weatherIcon(95).label).toBe('weather.thunder')
  for (const c of [0, 2, 3, 45, 61, 71, 95]) expect(weatherIcon(c).icon).toBeTruthy()
  expect(weatherIcon(1234)).toEqual({ icon: weatherIcon(1234).icon, label: 'weather.unknown' })
  expect(weatherIcon(1234).icon).toBeTruthy()
})

test('searchPlaces encodes the name and returns results', async () => {
  const results = [{ name: 'Stockton', admin1: 'California', country: 'United States', latitude: 37.9577, longitude: -121.2908 }]
  const fetchFn = okJson({ results })
  expect(await searchPlaces('San José', fetchFn)).toEqual(results)
  expect(fetchFn).toHaveBeenCalledWith('https://geocoding-api.open-meteo.com/v1/search?name=San%20Jos%C3%A9&count=5&language=en&format=json')
})

test('searchPlaces returns [] when there are no matches', async () => {
  expect(await searchPlaces('zzzz', okJson({}))).toEqual([])
})
