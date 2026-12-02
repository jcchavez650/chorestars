import SubmitPhoto from './SubmitPhoto.jsx'
import { formatTime } from '../lib/format.js'
import { useT } from '../i18n/index.jsx'

function statusFor(inst, me, names, canSubmit, isPast, t) {
  const takenByOther = inst.claimed_by && inst.claimed_by !== me.user_id
  if (takenByOther && (inst.status === 'pending' || inst.status === 'approved')) {
    return { pill: '', text: t('chore.takenBy', { name: names[inst.claimed_by] ?? t('chore.someone') }) }
  }
  switch (inst.status) {
    case 'approved': return { pill: 'ok', text: t('chore.done') }
    case 'pending': return { pill: 'warn', text: t('chore.waitingParent') }
    case 'missed': return { pill: 'bad', text: t('chore.missed') }
    case 'excused': return { pill: '', text: t('chore.excused') }
    default:
      if (canSubmit) return null
      return isPast ? { pill: 'bad', text: t('chore.missed') } : { pill: '', text: t('chore.comingUp') }
  }
}

export default function ChoreRow({ inst, me, names, canSubmit, isPast, busy, error, rejectedNote, onPhoto }) {
  const { t, name } = useT()
  const status = statusFor(inst, me, names, canSubmit, isPast, t)
  const shared = inst.assignees.length > 1
  const done = inst.status === 'approved' || inst.status === 'excused'
  return (
    <li className={done ? 'card chore done' : 'card chore'}>
      <span className="emoji" aria-hidden="true">{inst.emoji}</span>
      <div className="body">
        <div className="title">{name(inst)}</div>
        <div className="small muted">
          {inst.time_of_day && <>{formatTime(inst.time_of_day)} · </>}
          {shared && <>{t('chore.shared')} · </>}
          {!inst.recurring && <>{t('chore.due', { date: inst.day.slice(5) })} · </>}
          <span className="stars">{inst.stars}⭐</span>
        </div>
        {rejectedNote && inst.status === 'open' && <div className="small error">{t('chore.sentBack', { note: rejectedNote })}</div>}
        {error && <div className="small error" role="alert">{error}</div>}
      </div>
      {status ? (
        <span className={`pill ${status.pill}`}>{status.text}</span>
      ) : (
        <SubmitPhoto title={name(inst)} busy={busy} onPhoto={onPhoto} />
      )}
    </li>
  )
}
