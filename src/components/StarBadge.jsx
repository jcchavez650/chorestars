import { useT } from '../i18n/index.jsx'

export default function StarBadge({ stars }) {
  const { t } = useT()
  return (
    <span className={stars < 0 ? 'stars negative' : 'stars'} aria-label={t('common.starsCount', { n: stars })}>
      ⭐ {stars}
    </span>
  )
}
