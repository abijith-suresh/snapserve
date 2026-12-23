import { formatDuration, formatInr } from '@/features/pro/format'

/** 4.75 -> "4.8", 5 -> "5.0": one decimal, as people read star ratings. */
export function formatRating(average: number): string {
  return average.toFixed(1)
}

/** "1 review", "12 reviews". */
export function reviewCount(count: number): string {
  return count === 1 ? '1 review' : `${count.toLocaleString('en-IN')} reviews`
}

/**
 * How a starting price reads on a card: what the cheapest job costs, which is the fixed price, or
 * for hourly work the rate times the shortest booking.
 */
export function startingPrice(price: {
  amount: number
  pricingType: 'FIXED' | 'HOURLY'
  durationMinutes: number
}): { amount: string; unit: string } {
  const amount = formatInr(price.amount)
  if (price.pricingType === 'FIXED') return { amount, unit: 'fixed price' }
  if (price.durationMinutes === 60) return { amount, unit: 'per hour' }
  return { amount, unit: `for ${formatDuration(price.durationMinutes)}` }
}

/** "Asha Rao" -> "Asha". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

/** The calendar date (YYYY-MM-DD) an instant falls on in `timeZone`. */
export function localDate(instant: Date, timeZone: string): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant)
}

/** Another calendar date, `days` later. Pure date arithmetic: no time zone is involved. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const next = new Date(Date.UTC(year, month - 1, day + days))
  return next.toISOString().slice(0, 10)
}

/** Noon UTC keeps the calendar date the same in any zone when formatting it. */
function noonUtc(date: string): Date {
  return new Date(`${date}T12:00:00Z`)
}

/** "Thursday, 24 December" for a slot day, with the year when asked for in full. */
export function longDate(date: string, year?: 'numeric'): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year,
    timeZone: 'UTC',
  }).format(noonUtc(date))
}

/**
 * A slot day as a short label: "Today", "Tomorrow", or "Sat 13 Dec", and the long form for screen
 * readers and titles: "Saturday 13 December".
 */
export function dayLabel(
  date: string,
  timeZone: string,
  now: Date = new Date()
): { short: string; long: string } {
  const today = localDate(now, timeZone)
  const noon = noonUtc(date)
  const long = longDate(date)
  if (date === today) return { short: 'Today', long: `Today, ${long}` }
  if (date === addDays(today, 1)) return { short: 'Tomorrow', long: `Tomorrow, ${long}` }
  const short = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(noon)
  return { short, long }
}

/** "24 Dec" for a slot day. */
export function dayMonth(date: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(noonUtc(date))
}

/** "9:00 am" in `timeZone`. */
export function slotTime(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(new Date(instant))
    .replace(/\s?([ap])\.?m\.?/i, (_, letter: string) => ` ${letter.toLowerCase()}m`)
}

/** "Member since 2026" style: the month and year someone joined. */
export function joined(instant: string): string {
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(
    new Date(instant)
  )
}

/** "12 Dec 2026" for review dates. */
export function shortDate(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(instant))
}
