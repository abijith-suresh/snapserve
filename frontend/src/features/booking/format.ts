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

/** How each status reads to the viewer, given the other person's first name. */
export function describeStatus(
  status: BookingStatus,
  otherName: string,
  viewer: BookingViewer = 'CUSTOMER'
): { label: string; tone: StatusTone; explanation: string } {
  const pro = viewer === 'PROVIDER'
  switch (status) {
    case 'REQUESTED':
      return {
        label: 'Requested',
        tone: 'signal',
        explanation: pro
          ? `${otherName} is waiting for your answer. If you don’t give one before the start time, the request expires.`
          : `Waiting for ${otherName} to accept. If they don’t answer before the start time, the request expires.`,
      }
    case 'CONFIRMED':
      return {
        label: 'Confirmed',
        tone: 'success',
        explanation: pro
          ? `You accepted. ${otherName} is expecting you at the address below.`
          : `${otherName} accepted. They’ll come to the address below at the time booked.`,
      }
    case 'DECLINED':
      return {
        label: 'Declined',
        tone: 'muted',
        explanation: pro
          ? 'You declined this request. The time is open again.'
          : `${otherName} couldn’t take this one. Try another time or another pro.`,
      }
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'muted', explanation: 'This booking was cancelled.' }
    case 'EXPIRED':
      return {
        label: 'Expired',
        tone: 'muted',
        explanation: pro
          ? 'This request wasn’t answered before its start time, so it lapsed.'
          : `${otherName} didn’t answer before the start time, so the request lapsed.`,
      }
    case 'COMPLETED':
      return {
        label: 'Completed',
        tone: 'done',
        explanation: pro ? 'You marked this job completed.' : `${otherName} finished the job.`,
      }
  }
}

/** What a timeline step is called, from where the viewer stands. */
export function timelineLabel(
  status: BookingStatus,
  booking: Booking,
  viewer: BookingViewer
): string {
  switch (status) {
    case 'REQUESTED':
      return 'Request sent'
    case 'CONFIRMED':
      return 'Accepted'
    case 'DECLINED':
      return 'Declined'
    case 'EXPIRED':
      return 'Expired'
    case 'COMPLETED':
      return 'Completed'
    case 'CANCELLED': {
      const by = booking.cancellation?.by
      if (by === viewer) return 'Cancelled by you'
      return `Cancelled by ${(by === 'PROVIDER' ? booking.pro : booking.customer).displayName}`
    }
  }
}

/** "Mon 15 Dec, 10:00 am", for when something happened. */
export function momentLabel(instant: string, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(instant))
  return `${day}, ${slotTime(instant, timeZone)}`
}
