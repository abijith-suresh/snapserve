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
 * How a starting price reads on a card. The headline amount is what the cheapest job costs: the
 * fixed price, or for hourly work the rate times the shortest booking. Hourly work adds its rate on
 * a second line, in the same words the pro page uses: "₹450 per hour · at least 2 hours".
 */
export function startingPrice(price: {
  amount: number
  pricingType: 'FIXED' | 'HOURLY'
  rate?: number | null
  durationMinutes: number
}): { amount: string; unit: string; detail: string | null } {
  if (price.pricingType === 'FIXED') {
    return { amount: formatInr(price.amount), unit: 'fixed price', detail: null }
  }
  // An hour-long minimum costs exactly the rate, so the second line would only repeat it.
  if (price.durationMinutes === 60) {
    return { amount: formatInr(price.amount), unit: 'per hour', detail: null }
  }
  return {
    amount: formatInr(price.amount),
    unit: `for ${formatDuration(price.durationMinutes)}`,
    detail:
      price.rate == null
        ? null
        : `${formatInr(price.rate)} per hour · at least ${formatDuration(price.durationMinutes)}`,
  }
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

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  const next = new Date(Date.UTC(year, month - 1, day + days))
  return next.toISOString().slice(0, 10)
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
  const [year, month, day] = date.split('-').map(Number) as [number, number, number]
  // Noon UTC keeps the calendar date the same in any zone when formatting the weekday.
  const noon = new Date(Date.UTC(year, month - 1, day, 12))
  const long = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(noon)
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

/** "India time (IST)" for the default zone; other zones by their long name, e.g. "Gulf Standard Time". */
export function zoneName(timeZone: string): string {
  if (timeZone === 'Asia/Kolkata') return 'India time (IST)'
  const part = new Intl.DateTimeFormat('en-IN', { timeZone, timeZoneName: 'long' })
    .formatToParts(new Date())
    .find((item) => item.type === 'timeZoneName')
  return part?.value ?? timeZone
}
