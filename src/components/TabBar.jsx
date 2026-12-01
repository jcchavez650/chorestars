import { NavLink } from 'react-router-dom'
import { useT } from '../i18n/index.jsx'

// tabs: [{ to, label, icon, badge }]
export default function TabBar({ tabs }) {
  const { t: tr } = useT()
  return (
    <nav className="tabbar">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>
          <span className="tab-icon" aria-hidden="true">{t.icon}</span>
          <span>{t.label}</span>
          {t.badge > 0 && <span className="tab-badge" aria-label={tr('nav.waiting', { n: t.badge })}>{t.badge}</span>}
        </NavLink>
      ))}
    </nav>
  )
}
