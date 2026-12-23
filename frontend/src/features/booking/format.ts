import type { StatusTone } from '@/components/ui/status'
import { dayLabel, localDate, slotTime } from '@/features/discovery/format'
import type { BookingStatus } from './api'

/** "Monday 15 December" (or "Tomorrow, Monday 15 December") for the day an instant falls on. */
export function bookingDay(instant: string, timeZone: string, now: Date = new Date()): string {
  return dayLabel(localDate(new Date(instant), timeZone), timeZone, now).long
}

/** "10:00 am – 12:30 pm". */
export function timeRange(start: string, end: string, timeZone: string): string {
  return `${slotTime(start, timeZone)} – ${slotTime(end, timeZone)}`
}

const STATUS: Record<BookingStatus, { label: string; tone: StatusTone }> = {
  REQUESTED: { label: 'Requested', tone: 'signal' },
  CONFIRMED: { label: 'Confirmed', tone: 'success' },
  DECLINED: { label: 'Declined', tone: 'muted' },
  CANCELLED: { label: 'Cancelled', tone: 'muted' },
  EXPIRED: { label: 'Expired', tone: 'muted' },
  COMPLETED: { label: 'Completed', tone: 'done' },
}

export function describeStatus(status: BookingStatus): { label: string; tone: StatusTone } {
  return STATUS[status]
}

/** Whether an instant falls in another calendar year than now, so a date must say which. */
function otherYear(instant: string, timeZone: string, now: Date): boolean {
  return localDate(new Date(instant), timeZone).slice(0, 4) !== localDate(now, timeZone).slice(0, 4)
}

function format(instant: string, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone }).format(new Date(instant))
}

/** "20 Dec", or "20 Dec 2025" in another year. */
export function shortDay(instant: string, timeZone: string, now: Date = new Date()): string {
  return format(instant, timeZone, {
    day: 'numeric',
    month: 'short',
    year: otherYear(instant, timeZone, now) ? 'numeric' : undefined,
  })
}

/** "Tuesday 22 December", with the year when it isn't this one. */
export function longDay(instant: string, timeZone: string, now: Date = new Date()): string {
  return format(instant, timeZone, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: otherYear(instant, timeZone, now) ? 'numeric' : undefined,
  }).replace(',', '')
}

/**
 * The parts of a row's date block. The weekday reads "Today" on the day itself; the month shows
 * only when it isn't this month, with the year when it isn't this year.
 */
export function dateBlock(
  instant: string,
  timeZone: string,
  now: Date = new Date()
): { weekday: string; day: string; month: string | null; today: boolean } {
  const date = localDate(new Date(instant), timeZone)
  const nowDate = localDate(now, timeZone)
  const today = date === nowDate
  return {
    weekday: today ? 'Today' : format(instant, timeZone, { weekday: 'short' }),
    day: format(instant, timeZone, { day: 'numeric' }),
    month:
      date.slice(0, 7) === nowDate.slice(0, 7)
        ? null
        : format(instant, timeZone, {
            month: 'short',
            year: otherYear(instant, timeZone, now) ? 'numeric' : undefined,
          }),
    today,
  }
}
