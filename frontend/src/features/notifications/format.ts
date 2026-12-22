const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

/** "just now", "5 minutes ago", "yesterday"; after a week, the date: "12 Dec". */
export function relativeTime(instant: string, now: Date = new Date()): string {
  const then = new Date(instant)
  // A server clock slightly ahead of this one still reads as "just now".
  const minutes = Math.floor(Math.max(0, now.getTime() - then.getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return RELATIVE.format(-minutes, 'minute')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return RELATIVE.format(-hours, 'hour')
  const days = Math.floor(hours / 24)
  if (days < 7) return RELATIVE.format(-days, 'day')
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(then.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(then)
}
