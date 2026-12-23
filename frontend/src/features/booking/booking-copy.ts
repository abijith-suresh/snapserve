import type { StatusTone } from '@/components/ui/status'
import { firstName } from '@/features/discovery/format'
import type { Booking, BookingViewer } from './api'

/*
 * What a booking says about itself, in one place: the words its row shows, the headline and next
 * line its page leads with, and the steps of its progress. Each depends on the stage it has
 * reached and on who is looking.
 */

/** Where a booking stands: its status, split further by time and by its review. */
export type BookingStage =
  | 'requested'
  | 'confirmed'
  /** Confirmed, and its booked time is running now. */
  | 'underway'
  /** Confirmed, its time gone by, and not yet marked completed. */
  | 'passed'
  | 'unreviewed'
  | 'reviewed'
  | 'declined'
  | 'cancelledByCustomer'
  | 'cancelledByPro'
  /** Nobody answered in time, including a request the expiry job has yet to close. */
  | 'expired'

export function stageOf(booking: Booking, now: number = Date.now()): BookingStage {
  switch (booking.status) {
    case 'REQUESTED':
      return Date.parse(booking.scheduledStart) <= now ? 'expired' : 'requested'
    case 'CONFIRMED':
      if (Date.parse(booking.scheduledEnd) <= now) return 'passed'
      return Date.parse(booking.scheduledStart) <= now ? 'underway' : 'confirmed'
    case 'COMPLETED':
      return booking.review ? 'reviewed' : 'unreviewed'
    case 'CANCELLED':
      return booking.cancellation?.by === 'PROVIDER' ? 'cancelledByPro' : 'cancelledByCustomer'
    case 'DECLINED':
      return 'declined'
    case 'EXPIRED':
      return 'expired'
  }
}

/** Who has to move, for colour: someone, nobody because it's on, or nobody because it's over. */
export type CardTone = 'waiting' | 'on' | 'done' | 'off'

export interface BookingSummary {
  headline: string
  next: string
  tone: CardTone
  /** Nothing came of it, so the customer is offered another pro. */
  findPro?: true
}

interface Words {
  booking: Booking
  pro: string
  customer: string
  /** The request was called off before the pro ever accepted it. */
  withdrawn: boolean
  /** The booked time is still to come, so calling it off gave it back. */
  ahead: boolean
}

type Summaries = Record<BookingStage, Record<BookingViewer, (words: Words) => BookingSummary>>

/** A review an admin took down: nothing is posted any more, and nobody has anything left to do. */
const HIDDEN: BookingSummary = {
  headline: 'All done',
  next: 'Nothing more for you to do.',
  tone: 'done',
}

const SUMMARY: Summaries = {
  requested: {
    CUSTOMER: ({ pro }) => ({
      headline: `Waiting for ${pro} to answer`,
      next: 'If there’s no answer by the start time, the request expires.',
      tone: 'waiting',
    }),
    PROVIDER: ({ customer }) => ({
      headline: `${customer} is waiting for your answer`,
      next: 'Accept or decline before the start time, or the request expires.',
      tone: 'waiting',
    }),
  },
  confirmed: {
    CUSTOMER: ({ pro }) => ({
      headline: `${pro} is booked`,
      next: `Nothing for you to do until ${pro} arrives.`,
      tone: 'on',
    }),
    PROVIDER: ({ customer }) => ({
      headline: `You’re booked with ${customer}`,
      next: 'Be there at the booked time. Mark the job completed once it’s over.',
      tone: 'on',
    }),
  },
  underway: {
    CUSTOMER: ({ pro }) => ({
      headline: `It’s time for ${pro}’s visit`,
      next: `You can review it once ${pro} marks it done.`,
      tone: 'on',
    }),
    PROVIDER: ({ customer }) => ({
      headline: `It’s time for your job with ${customer}`,
      next: 'Mark it completed once the booked time is over.',
      tone: 'on',
    }),
  },
  passed: {
    CUSTOMER: ({ pro }) => ({
      headline: `${pro} hasn’t marked this done yet`,
      next: 'You can review it once they do.',
      tone: 'waiting',
    }),
    PROVIDER: ({ customer }) => ({
      headline: 'Is this job done?',
      next: `Mark it completed so ${customer} can review it.`,
      tone: 'waiting',
    }),
  },
  unreviewed: {
    CUSTOMER: () => ({
      headline: 'The job is done',
      next: 'Your review is the last step.',
      tone: 'waiting',
    }),
    PROVIDER: ({ customer }) => ({
      headline: 'Job completed',
      next: `${customer} hasn’t reviewed it yet. Nothing for you to do.`,
      tone: 'done',
    }),
  },
  reviewed: {
    CUSTOMER: ({ booking, pro }) =>
      booking.review?.hidden
        ? HIDDEN
        : {
            headline: 'All done',
            next: booking.review?.reply
              ? `${pro} replied to your review.`
              : 'Your review is posted.',
            tone: 'done',
          },
    PROVIDER: ({ booking, customer }) => {
      if (booking.review?.hidden) return HIDDEN
      if (booking.canReply) {
        return {
          headline: `${customer} reviewed this job`,
          next: 'Your reply is the last step.',
          tone: 'waiting',
        }
      }
      return { headline: 'All done', next: `You replied to ${customer}’s review.`, tone: 'done' }
    },
  },
  declined: {
    CUSTOMER: ({ pro }) => ({
      headline: `${pro} declined this request`,
      next: 'Nothing is booked. Choose another pro or time.',
      tone: 'off',
      findPro: true,
    }),
    PROVIDER: ({ customer }) => ({
      headline: 'You declined this request',
      next: `${customer} has been told. Nothing more to do.`,
      tone: 'off',
    }),
  },
  cancelledByCustomer: {
    CUSTOMER: ({ pro, withdrawn }) => ({
      headline: withdrawn ? 'You withdrew this request' : 'You cancelled this booking',
      next: `${pro} can see it’s off.`,
      tone: 'off',
      findPro: true,
    }),
    PROVIDER: ({ customer, withdrawn, ahead }) => ({
      headline: withdrawn
        ? `${customer} withdrew this request`
        : `${customer} cancelled this booking`,
      next: ahead ? 'The time is open again. Nothing for you to do.' : 'Nothing for you to do.',
      tone: 'off',
    }),
  },
  cancelledByPro: {
    CUSTOMER: ({ pro }) => ({
      headline: `${pro} cancelled this booking`,
      next: 'Nothing is booked now. Choose another pro or time.',
      tone: 'off',
      findPro: true,
    }),
    PROVIDER: ({ customer, ahead }) => ({
      headline: 'You cancelled this booking',
      next: ahead
        ? `${customer} can see it’s off, and the time is open again.`
        : `${customer} can see it’s off.`,
      tone: 'off',
    }),
  },
  expired: {
    CUSTOMER: ({ pro }) => ({
      headline: `${pro} didn’t answer in time`,
      next: 'The request expired. Choose another pro or time.',
      tone: 'off',
      findPro: true,
    }),
    PROVIDER: () => ({
      headline: 'You didn’t answer in time',
      next: 'The request expired, so nothing is booked.',
      tone: 'off',
    }),
  },
}

function accepted(booking: Booking): boolean {
  return booking.timeline.some((entry) => entry.status === 'CONFIRMED')
}

function wordsFor(booking: Booking, now: number): Words {
  return {
    booking,
    pro: firstName(booking.pro.displayName),
    customer: firstName(booking.customer.displayName),
    withdrawn: !accepted(booking),
    ahead: Date.parse(booking.scheduledStart) > now,
  }
}

/** The headline and next line a booking's page leads with. */
export function summaryOf(
  booking: Booking,
  viewer: BookingViewer,
  now: number = Date.now()
): BookingSummary {
  return SUMMARY[stageOf(booking, now)][viewer](wordsFor(booking, now))
}

/** Where a booking stands, in the few words its row has room for. */
export function rowStatus(
  booking: Booking,
  viewer: BookingViewer,
  now: number = Date.now()
): { label: string; tone: StatusTone } {
  const isPro = viewer === 'PROVIDER'
  const { pro, customer } = wordsFor(booking, now)
  switch (stageOf(booking, now)) {
    case 'requested':
      return { label: isPro ? 'Waiting for you' : `Waiting for ${pro}`, tone: 'signal' }
    case 'confirmed':
    case 'underway':
      return { label: 'Confirmed', tone: 'success' }
    case 'passed':
      return { label: 'Not marked done', tone: 'signal' }
    case 'unreviewed':
      return booking.canReview
        ? { label: 'Leave a review', tone: 'signal' }
        : { label: 'Completed', tone: 'done' }
    case 'reviewed':
      return { label: 'Completed', tone: 'done' }
    case 'declined':
      return { label: isPro ? 'You declined' : 'Declined', tone: 'muted' }
    case 'cancelledByCustomer':
      return { label: isPro ? `Cancelled by ${customer}` : 'Cancelled by you', tone: 'muted' }
    case 'cancelledByPro':
      return { label: isPro ? 'Cancelled by you' : `Cancelled by ${pro}`, tone: 'muted' }
    case 'expired':
      return { label: 'Not answered', tone: 'muted' }
  }
}

export interface Step {
  key: 'requested' | 'accepted' | 'done' | 'review' | 'ended'
  label: string
  /** `ended` is where a booking that fell through stopped. */
  state: 'done' | 'current' | 'next' | 'ended'
  /** When it happened. */
  at?: string
  /** Who it waits for. */
  waiting?: string
}

/** The booking's progress, ending where it really ended for one that fell through. */
export function progressOf(
  booking: Booking,
  viewer: BookingViewer,
  now: number = Date.now()
): Step[] {
  const isPro = viewer === 'PROVIDER'
  const { pro, customer, withdrawn } = wordsFor(booking, now)
  const stage = stageOf(booking, now)
  const at = (status: Booking['status']) =>
    booking.timeline.find((entry) => entry.status === status)?.at

  const requested: Step = {
    key: 'requested',
    label: 'Requested',
    state: 'done',
    at: at('REQUESTED'),
  }
  const acceptedStep = (state: Step['state'], waiting?: string): Step => ({
    key: 'accepted',
    label: 'Accepted',
    state,
    at: at('CONFIRMED'),
    waiting,
  })
  const ended = (label: string, status: Booking['status']): Step => ({
    key: 'ended',
    label,
    state: 'ended',
    at: at(status),
  })

  switch (stage) {
    case 'declined':
      return [requested, ended('Declined', 'DECLINED')]
    case 'expired':
      return [requested, ended('Expired', 'EXPIRED')]
    case 'cancelledByCustomer':
    case 'cancelledByPro': {
      const last = ended(withdrawn ? 'Withdrawn' : 'Cancelled', 'CANCELLED')
      return withdrawn ? [requested, last] : [requested, acceptedStep('done'), last]
    }
  }

  const doer = isPro ? 'you' : pro
  const done = (state: Step['state'], waiting?: string): Step => ({
    key: 'done',
    label: 'Job done',
    state,
    at: at('COMPLETED'),
    waiting,
  })
  const review = (state: Step['state'], waiting?: string): Step => ({
    key: 'review',
    label: isPro ? `${customer}’s review` : 'Your review',
    state,
    at: booking.review?.createdAt,
    waiting,
  })

  switch (stage) {
    case 'requested':
      return [
        requested,
        acceptedStep('current', `Waiting for ${doer}`),
        done('next'),
        review('next'),
      ]
    case 'confirmed':
    case 'underway':
      return [requested, acceptedStep('done'), done('current'), review('next')]
    case 'passed':
      return [
        requested,
        acceptedStep('done'),
        done('current', `Waiting for ${doer}`),
        review('next'),
      ]
    case 'unreviewed':
      return [
        requested,
        acceptedStep('done'),
        done('done'),
        review('current', isPro ? `Waiting for ${customer}` : undefined),
      ]
    case 'reviewed':
      return [requested, acceptedStep('done'), done('done'), review('done')]
  }
}
