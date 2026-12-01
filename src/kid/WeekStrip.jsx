import { useT } from '../i18n/index.jsx'

export default function WeekStrip({ days, selected, today, onSelect }) {
  const { t } = useT()
  return (
    <div className="week" role="group" aria-label={t('week.pickDay')}>
      {days.map((d, i) => {
        const dd = Number(d.slice(8))
        const cls = ['day', d === selected && 'selected', d === today && 'today'].filter(Boolean).join(' ')
        return (
          <button key={d} type="button" className={cls} aria-label={`${t(`day.${i}`)} ${dd}`} aria-pressed={d === selected} onClick={() => onSelect(d)}>
            {t(`day.${i}`)}
            <b>{dd}</b>
          </button>
        )
      })}
    </div>
  )
}
