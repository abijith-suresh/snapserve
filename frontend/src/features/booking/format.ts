import { dayLabel, localDate, slotTime } from '@/features/discovery/format'
import type { Booking, BookingStatus, BookingViewer } from './api'

/** "Monday 15 December" (or "Tomorrow, Monday 15 December") for the day an instant falls on. */
export function bookingDay(instant: string, timeZone: string, now: Date = new Date()): string {
  return dayLabel(localDate(new Date(instant), timeZone), timeZone, now).long
}

/** "10:00 am – 12:30 pm". */
export function timeRange(start: string, end: string, timeZone: string): string {
  return `${slotTime(start, timeZone)} – ${slotTime(end, timeZone)}`
}

export type StatusTone = 'signal' | 'success' | 'muted' | 'done'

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

/** Accepted, and its time has gone by: it stays so until the pro marks it completed. */
export function awaitingCompletion(booking: Booking, now: number = Date.now()): boolean {
  return booking.status === 'CONFIRMED' && Date.parse(booking.scheduledEnd) <= now
}

/** The status in the viewer's words: who cancelled, and a passed job that isn't wrapped up. */
export function statusLabel(booking: Booking, viewer: BookingViewer): string {
  if (awaitingCompletion(booking)) return 'Awaiting completion'
  const by = booking.cancellation?.by
  if (booking.status !== 'CANCELLED' || !by) return describeStatus(booking.status).label
  if (by === viewer) return 'Cancelled by you'
  return `Cancelled by ${(by === 'PROVIDER' ? booking.pro : booking.customer).displayName}`
}

/** "Today" or "Tomorrow", else "Monday 28 December", to head a day's jobs. */
export function dayHeading(instant: string, timeZone: string, now: Date = new Date()): string {
  const day = dayLabel(localDate(new Date(instant), timeZone), timeZone, now).short
  if (day === 'Today' || day === 'Tomorrow') return day
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(new Date(instant))
}

/** "Sat 26 Dec, 10:00 am" for a row, with "Today" or "Tomorrow", and the year if it isn't this one. */
export function rowTime(instant: string, timeZone: string, now: Date = new Date()): string {
  const date = localDate(new Date(instant), timeZone)
  const relative = dayLabel(date, timeZone, now).short
  const day =
    relative === 'Today' || relative === 'Tomorrow'
      ? relative
      : new Intl.DateTimeFormat('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: date.slice(0, 4) === localDate(now, timeZone).slice(0, 4) ? undefined : 'numeric',
          timeZone,
        }).format(new Date(instant))
  return `${day}, ${slotTime(instant, timeZone)}`
}
