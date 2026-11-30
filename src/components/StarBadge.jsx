export default function StarBadge({ stars, label = 'stars' }) {
  return (
    <span className={stars < 0 ? 'stars negative' : 'stars'} aria-label={`${stars} ${label}`}>
      ⭐ {stars}
    </span>
  )
}
