import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

// Validated categorical order (light/dark set in styles.css as --series-N). Color follows the kid, by family order.
const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-6)']

const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`)
import { useT } from '../i18n/index.jsx'

const weekLabel = (w, locale) => new Date(`${w}T12:00:00Z`).toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' })

function EndLabel({ x, y, index, value, name, count }) {
  if (index !== count - 1 || value == null) return null
  return <text x={x + 6} y={y + 4} fontSize={12} fontWeight={700} fill="var(--ink)">{name}</text>
}

/** Weekly completion per kid. data: [{ week, [kidId]: rate|null }]; kids: [{ user_id, display_name }] */
export default function TrendChart({ data, kids }) {
  const { t, locale } = useT()
  return (
    <div style={{ width: '100%', height: 240 }} role="img" aria-label={t('chart.aria')}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 52, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="week" tickFormatter={(w) => weekLabel(w, locale)} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--line)' }} tickLine={false} />
          <YAxis domain={[0, 1]} ticks={[0, 0.5, 1]} tickFormatter={pct} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            formatter={(v, name) => [pct(v), name]}
            labelFormatter={(w) => t('chart.weekOf', { date: weekLabel(w, locale) })}
            contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)' }}
            cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
          />
          {kids.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: 'var(--ink)' }}>{v}</span>} />}
          {kids.map((k, i) => (
            <Line
              key={k.user_id}
              type="monotone"
              dataKey={k.user_id}
              name={k.display_name}
              stroke={SERIES[i % SERIES.length]}
              strokeWidth={2}
              dot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)', fill: SERIES[i % SERIES.length] }}
              activeDot={{ r: 6, stroke: 'var(--card)', strokeWidth: 2 }}
              connectNulls
              isAnimationActive={false}
              label={kids.length <= 4 ? (p) => <EndLabel {...p} name={k.display_name} count={data.length} /> : false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
