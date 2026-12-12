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

export type StatusTone = 'signal' | 'success' | 'muted' | 'done'

/** How each status reads to the customer, given the pro's first name. */
export function describeStatus(
  status: BookingStatus,
  proName: string
): { label: string; tone: StatusTone; explanation: string } {
  switch (status) {
    case 'REQUESTED':
      return {
        label: 'Requested',
        tone: 'signal',
        explanation: `Waiting for ${proName} to accept. If they don’t answer before the start time, the request expires.`,
      }
    case 'CONFIRMED':
      return {
        label: 'Confirmed',
        tone: 'success',
        explanation: `${proName} accepted. They’ll come to the address below at the time booked.`,
      }
    case 'DECLINED':
      return {
        label: 'Declined',
        tone: 'muted',
        explanation: `${proName} couldn’t take this one. Try another time or another pro.`,
      }
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'muted', explanation: 'This booking was cancelled.' }
    case 'EXPIRED':
      return {
        label: 'Expired',
        tone: 'muted',
        explanation: `${proName} didn’t answer before the start time, so the request lapsed.`,
      }
    case 'COMPLETED':
      return { label: 'Completed', tone: 'done', explanation: `${proName} finished the job.` }
  }
}
