import { rowState } from '../lib/kitchen.js'
import { useT } from '../i18n/index.jsx'

const ICON = { done: '✅', waiting: '⏳', todo: '⬜', excused: '➖' }

function Row({ row, shared, nameOf }) {
  const { t, name } = useT()
  const state = rowState(row)
  const label = { done: t('day.done'), waiting: t('kitchen.waiting'), todo: t('day.todo'), excused: t('chore.excused') }[state]
  return (
    <li className={`k-row ${state}${state === 'excused' ? ' excused' : ''}`}>
      <span className="k-state" role="img" aria-label={label}>{ICON[state]}</span>
      <span className="k-chore">
        <span aria-hidden="true">{row.emoji}</span> <span className="k-title">{name(row)}</span>
        {shared && state === 'done' && row.claimed_by && <span className="k-by">{t('day.doneBy', { name: nameOf(row.claimed_by) })}</span>}
      </span>
    </li>
  )
}

// The kitchen shows only what's left (to do, or waiting for a parent); finished and excused chores are counted, not listed.
const LEFT = new Set(['todo', 'waiting'])
// Long lists switch to one line per chore so a whole day still fits on the screen.
const DENSE_AFTER = 6

function Card({ title, avatar, group, shared, nameOf }) {
  const { t } = useT()
  const left = group.rows.filter((r) => LEFT.has(rowState(r)))
  return (
    <section className="k-card" aria-label={title}>
      <h2 className="k-card-title"><span aria-hidden="true">{avatar}</span> {title}</h2>
      {group.rows.length === 0
        ? <p className="k-empty">{t('kitchen.noChores')}</p>
        : left.length === 0
          ? <p className="k-all-done">{t('kitchen.allDone')}</p>
          : <ul className={left.length > DENSE_AFTER ? 'k-rows dense' : 'k-rows'}>{left.map((r) => <Row key={r.id} row={r} shared={shared} nameOf={nameOf} />)}</ul>}
      {group.rows.length > 0 && <div className="k-progress">{t('kitchen.progress', { done: group.done, total: group.total })}</div>}
    </section>
  )
}

/** One card per kid plus a Shared card (omitted when `groups.shared` is null). */
export default function ChoreCards({ groups, members }) {
  const { t } = useT()
  const nameOf = (id) => members.find((m) => m.user_id === id)?.display_name ?? ''
  return (
    <div className="k-cards">
      {groups.kids.map(({ kid, ...group }) => (
        <Card key={kid.user_id} title={kid.display_name} avatar={kid.avatar || '🧒'} group={group} nameOf={nameOf} />
      ))}
      {groups.shared && <Card title={t('kitchen.shared')} avatar="🤝" group={groups.shared} shared nameOf={nameOf} />}
    </div>
  )
}
