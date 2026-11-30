import { DAY_LETTERS } from '../lib/time.js'

export default function WeekStrip({ days, selected, today, onSelect }) {
  return (
    <div className="week" role="group" aria-label="Pick a day">
      {days.map((d, i) => {
        const dd = Number(d.slice(8))
        const cls = ['day', d === selected && 'selected', d === today && 'today'].filter(Boolean).join(' ')
        return (
          <button key={d} type="button" className={cls} aria-label={`${DAY_LETTERS[i]} ${dd}`} aria-pressed={d === selected} onClick={() => onSelect(d)}>
            {DAY_LETTERS[i]}
            <b>{dd}</b>
          </button>
        )
      })}
    </div>
  )
}
