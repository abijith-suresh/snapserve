import { z } from 'zod'
import type { WorkingHours, WorkingHoursRequest } from './api'

/** ISO weekdays, Monday first, as the API numbers them. */
export const DAYS = [
  { number: 1, name: 'Monday', short: 'Mon' },
  { number: 2, name: 'Tuesday', short: 'Tue' },
  { number: 3, name: 'Wednesday', short: 'Wed' },
  { number: 4, name: 'Thursday', short: 'Thu' },
  { number: 5, name: 'Friday', short: 'Fri' },
  { number: 6, name: 'Saturday', short: 'Sat' },
  { number: 7, name: 'Sunday', short: 'Sun' },
] as const

export const MAX_RANGES_PER_DAY = 6

export interface RangeValues {
  /** HH:mm, on a 30-minute step */
  start: string
  end: string
}

export interface DayValues {
  enabled: boolean
  /** Kept while the day is switched off, so switching it back on restores them. */
  ranges: RangeValues[]
}

export interface WeekValues {
  /** Seven days, Monday first. */
  days: DayValues[]
}

export const MESSAGES = {
  inverted: 'End time must be after the start time',
  overlap: 'This overlaps another range on this day',
} as const

const DEFAULT_RANGE: RangeValues = { start: '09:00', end: '18:00' }

/** Onboarding's suggestion: Monday to Saturday, nine to six. Sunday off. */
export function defaultWeek(): WeekValues {
  return {
    days: DAYS.map((day) => ({ enabled: day.number <= 6, ranges: [{ ...DEFAULT_RANGE }] })),
  }
}

/** Every 30 minutes of the day, "00:00" to "23:30". */
export const TIMES: string[] = Array.from({ length: 48 }, (_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, '0')
  return `${hours}:${index % 2 === 0 ? '00' : '30'}`
})

/** "09:00" to "9:00 am". */
export function formatTime(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  const suffix = hours < 12 ? 'am' : 'pm'
  const hour = hours % 12 === 0 ? 12 : hours % 12
  return `${hour}:${String(minutes).padStart(2, '0')} ${suffix}`
}

export function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return hours * 60 + minutes
}

/** The week the API returned, as editable days. Days with no range are off, with a default range. */
export function weekFrom(hours: WorkingHours): WeekValues {
  return {
    days: DAYS.map((day) => {
      const ranges = hours.intervals
        .filter((interval) => interval.dayOfWeek === day.number)
        .map((interval) => ({ start: interval.start, end: interval.end }))
      return ranges.length > 0
        ? { enabled: true, ranges }
        : { enabled: false, ranges: [{ ...DEFAULT_RANGE }] }
    }),
  }
}

/** Where each range of the request came from, so server errors land on the right row. */
export interface RequestSource {
  day: number
  range: number
}

/** Only switched-on days are sent, each day's ranges in time order. */
export function toRequest(week: WeekValues): {
  body: WorkingHoursRequest
  sources: RequestSource[]
} {
  const entries: { dayOfWeek: number; start: string; end: string; source: RequestSource }[] = []
  week.days.forEach((day, dayIndex) => {
    if (!day.enabled) return
    day.ranges.forEach((range, rangeIndex) => {
      entries.push({
        dayOfWeek: dayIndex + 1,
        start: range.start,
        end: range.end,
        source: { day: dayIndex, range: rangeIndex },
      })
    })
  })
  return {
    body: {
      intervals: entries.map(({ dayOfWeek, start, end }) => ({ dayOfWeek, start, end })),
    },
    sources: entries.map((entry) => entry.source),
  }
}

export interface RangeProblem {
  day: number
  range: number
  message: string
}

/** The same rules the API applies, so a mistake shows before the round trip. */
export function validateWeek(week: WeekValues): RangeProblem[] {
  const problems: RangeProblem[] = []
  week.days.forEach((day, dayIndex) => {
    if (!day.enabled) return
    const valid: { range: number; start: number; end: number }[] = []
    day.ranges.forEach((range, rangeIndex) => {
      const start = minutesOf(range.start)
      const end = minutesOf(range.end)
      if (end <= start) {
        problems.push({ day: dayIndex, range: rangeIndex, message: MESSAGES.inverted })
      } else {
        valid.push({ range: rangeIndex, start, end })
      }
    })
    valid.sort((a, b) => a.start - b.start)
    // Compare with the furthest end so far, not only the previous range, so a range inside a
    // longer one is caught even when another range sits between them.
    let furthestEnd = -1
    for (const range of valid) {
      if (range.start < furthestEnd) {
        problems.push({ day: dayIndex, range: range.range, message: MESSAGES.overlap })
      }
      furthestEnd = Math.max(furthestEnd, range.end)
    }
  })
  return problems
}

const weekSchema = z
  .object({
    days: z.array(
      z.object({
        enabled: z.boolean(),
        ranges: z.array(z.object({ start: z.string(), end: z.string() })),
      })
    ),
  })
  .superRefine((week, context) => {
    for (const problem of validateWeek(week)) {
      context.addIssue({
        code: 'custom',
        path: ['days', problem.day, 'ranges', problem.range, 'end'],
        message: problem.message,
      })
    }
  })

export { weekSchema }

/** The next range to offer after the last one: starts where it ended, two hours long if it fits. */
export function nextRange(ranges: RangeValues[]): RangeValues {
  const last = ranges[ranges.length - 1]
  if (!last) return { ...DEFAULT_RANGE }
  const start = minutesOf(last.end)
  if (start > 22 * 60) return { ...DEFAULT_RANGE }
  const end = Math.min(start + 120, 23 * 60 + 30)
  return {
    start: TIMES[start / 30] ?? DEFAULT_RANGE.start,
    end: TIMES[end / 30] ?? DEFAULT_RANGE.end,
  }
}

/** "Mon to Sat, 9:00 am to 6:00 pm", or "Mon, Wed and Fri" style when the days differ. */
export function summarizeHours(hours: WorkingHours): string {
  if (hours.intervals.length === 0) return 'Not set'
  const byDay = DAYS.map((day) =>
    hours.intervals
      .filter((interval) => interval.dayOfWeek === day.number)
      .map((interval) => `${formatTime(interval.start)} to ${formatTime(interval.end)}`)
      .join(', ')
  )
  const working = DAYS.filter((_, index) => byDay[index])
  const distinct = new Set(byDay.filter(Boolean))
  if (distinct.size === 1) {
    return `${dayList(working.map((day) => day.number))}, ${[...distinct][0]}`
  }
  return `${working.length} ${working.length === 1 ? 'day' : 'days'} a week`
}

/** Consecutive days collapse: [1,2,3,4,5,6] is "Mon to Sat", [1,3,5] is "Mon, Wed, Fri". */
function dayList(numbers: number[]): string {
  const shortName = (number: number) => DAYS[number - 1]?.short ?? ''
  const first = numbers[0]
  const last = numbers[numbers.length - 1]
  if (first === undefined || last === undefined) return ''
  if (numbers.length >= 3 && last - first === numbers.length - 1) {
    return `${shortName(first)} to ${shortName(last)}`
  }
  return numbers.map(shortName).join(', ')
}

/** "India Standard Time" for "Asia/Kolkata"; falls back to the zone's own name. */
export function zoneName(timeZone: string): string {
  try {
    const part = new Intl.DateTimeFormat('en-IN', { timeZone, timeZoneName: 'long' })
      .formatToParts(new Date())
      .find((item) => item.type === 'timeZoneName')
    return part?.value ?? timeZone
  } catch {
    return timeZone
  }
}
