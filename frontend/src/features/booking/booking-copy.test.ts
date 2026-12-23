import { describe, expect, it } from 'vitest'
import type { Booking, BookingViewer } from './api'
import { type BookingStage, progressOf, rowStatus, stageOf, summaryOf } from './booking-copy'
import { dateBlock } from './format'

const NOW = Date.parse('2026-12-23T06:00:00Z')
const LATER = { scheduledStart: '2026-12-25T04:30:00Z', scheduledEnd: '2026-12-25T05:30:00Z' }
const EARLIER = { scheduledStart: '2026-12-21T04:30:00Z', scheduledEnd: '2026-12-21T05:30:00Z' }

const asked = { status: 'REQUESTED' as const, at: '2026-12-20T10:00:00Z' }
const agreed = { status: 'CONFIRMED' as const, at: '2026-12-20T12:00:00Z' }

function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'b1',
    status: 'REQUESTED',
    ...LATER,
    durationMinutes: 60,
    timeZone: 'Asia/Kolkata',
    service: {
      offeringId: 'o1',
      title: 'Switchboard repair',
      category: { slug: 'electrical', name: 'Electrical' },
      pricingType: 'FIXED',
      unitPrice: 350,
      currency: 'INR',
    },
    price: { amount: 350, currency: 'INR', estimate: false },
    address: { line1: 'Flat 302', city: 'Bengaluru', postalCode: '560038' },
    pro: { id: 'p1', displayName: 'Ramesh Gowda' },
    customer: { id: 'c1', displayName: 'Kavitha Murthy' },
    createdAt: asked.at,
    timeline: [asked],
    actions: [],
    canReview: false,
    canReply: false,
    ...overrides,
  }
}

const review = {
  id: 'r1',
  rating: 5,
  createdAt: '2026-12-22T10:00:00Z',
  hidden: false,
}
const reply = { body: 'Thanks!', createdAt: '2026-12-22T11:00:00Z' }

const to = (status: Booking['status'], at = '2026-12-21T10:00:00Z') => ({ status, at })

const completed = {
  status: 'COMPLETED' as const,
  ...EARLIER,
  timeline: [asked, agreed, to('COMPLETED')],
}

interface Case {
  name: string
  booking: Booking
  stage: BookingStage
  /** Headline, next line, row status; for the customer, then the pro. */
  CUSTOMER: [string, string, string]
  PROVIDER: [string, string, string]
  /** What the API sends the pro that differs from what it sends the customer. */
  forPro?: Partial<Booking>
  /** The customer is offered another pro. */
  findPro?: boolean
  /** Progress labels, the same for both but for the review's name. */
  steps: string[]
}

const CASES: Case[] = [
  {
    name: 'requested',
    booking: booking(),
    stage: 'requested',
    CUSTOMER: [
      'Waiting for Ramesh to answer',
      'If there’s no answer by the start time, the request expires.',
      'Waiting for Ramesh',
    ],
    PROVIDER: [
      'Kavitha is waiting for your answer',
      'Accept or decline before the start time, or the request expires.',
      'Waiting for you',
    ],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'confirmed',
    booking: booking({ status: 'CONFIRMED', timeline: [asked, agreed] }),
    stage: 'confirmed',
    CUSTOMER: ['Ramesh is booked', 'Nothing for you to do until Ramesh arrives.', 'Confirmed'],
    PROVIDER: [
      'You’re booked with Kavitha',
      'Be there at the booked time. Mark the job completed once it’s over.',
      'Confirmed',
    ],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'confirmed, its time passed',
    booking: booking({ status: 'CONFIRMED', ...EARLIER, timeline: [asked, agreed] }),
    stage: 'passed',
    CUSTOMER: [
      'Ramesh hasn’t marked this done yet',
      'You can review it once they do.',
      'Not marked done',
    ],
    PROVIDER: [
      'Is this job done?',
      'Mark it completed so Kavitha can review it.',
      'Not marked done',
    ],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'completed, not reviewed',
    booking: booking(completed),
    stage: 'unreviewed',
    CUSTOMER: ['The job is done', 'Your review is the last step.', 'Completed'],
    PROVIDER: [
      'Job completed',
      'Kavitha hasn’t reviewed it yet. Nothing for you to do.',
      'Completed',
    ],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'completed and reviewed',
    booking: booking({ ...completed, review }),
    forPro: { canReply: true },
    stage: 'reviewed',
    CUSTOMER: ['All done', 'Your review is posted.', 'Completed'],
    PROVIDER: ['Kavitha reviewed this job', 'Your reply is the last step.', 'Completed'],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'completed, reviewed and replied to',
    booking: booking({ ...completed, review: { ...review, reply } }),
    stage: 'reviewed',
    CUSTOMER: ['All done', 'Ramesh replied to your review.', 'Completed'],
    PROVIDER: ['All done', 'You replied to Kavitha’s review.', 'Completed'],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'completed, its review hidden',
    booking: booking({ ...completed, review: { ...review, hidden: true } }),
    stage: 'reviewed',
    CUSTOMER: ['All done', 'Nothing more for you to do.', 'Completed'],
    PROVIDER: ['All done', 'Nothing more for you to do.', 'Completed'],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'completed, its replied review hidden',
    booking: booking({ ...completed, review: { ...review, hidden: true, reply } }),
    stage: 'reviewed',
    CUSTOMER: ['All done', 'Nothing more for you to do.', 'Completed'],
    PROVIDER: ['All done', 'Nothing more for you to do.', 'Completed'],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'confirmed, its time running',
    booking: booking({
      status: 'CONFIRMED',
      scheduledStart: '2026-12-23T05:30:00Z',
      scheduledEnd: '2026-12-23T06:30:00Z',
      timeline: [asked, agreed],
    }),
    stage: 'underway',
    CUSTOMER: [
      'It’s time for Ramesh’s visit',
      'You can review it once Ramesh marks it done.',
      'Confirmed',
    ],
    PROVIDER: [
      'It’s time for your job with Kavitha',
      'Mark it completed once the booked time is over.',
      'Confirmed',
    ],
    steps: ['Requested', 'Accepted', 'Job done', 'review'],
  },
  {
    name: 'declined',
    booking: booking({ status: 'DECLINED', timeline: [asked, to('DECLINED')] }),
    stage: 'declined',
    CUSTOMER: [
      'Ramesh declined this request',
      'Nothing is booked. Choose another pro or time.',
      'Declined',
    ],
    PROVIDER: [
      'You declined this request',
      'Kavitha has been told. Nothing more to do.',
      'You declined',
    ],
    findPro: true,
    steps: ['Requested', 'Declined'],
  },
  {
    name: 'withdrawn by the customer before an answer',
    booking: booking({
      status: 'CANCELLED',
      cancellation: { by: 'CUSTOMER' },
      timeline: [asked, to('CANCELLED')],
    }),
    stage: 'cancelledByCustomer',
    CUSTOMER: ['You withdrew this request', 'Ramesh can see it’s off.', 'Cancelled by you'],
    PROVIDER: [
      'Kavitha withdrew this request',
      'The time is open again. Nothing for you to do.',
      'Cancelled by Kavitha',
    ],
    findPro: true,
    steps: ['Requested', 'Withdrawn'],
  },
  {
    name: 'cancelled by the customer after it was accepted',
    booking: booking({
      status: 'CANCELLED',
      cancellation: { by: 'CUSTOMER' },
      timeline: [asked, agreed, to('CANCELLED')],
    }),
    stage: 'cancelledByCustomer',
    CUSTOMER: ['You cancelled this booking', 'Ramesh can see it’s off.', 'Cancelled by you'],
    PROVIDER: [
      'Kavitha cancelled this booking',
      'The time is open again. Nothing for you to do.',
      'Cancelled by Kavitha',
    ],
    findPro: true,
    steps: ['Requested', 'Accepted', 'Cancelled'],
  },
  {
    name: 'cancelled by the pro',
    booking: booking({
      status: 'CANCELLED',
      cancellation: { by: 'PROVIDER', reason: 'Van broke down' },
      timeline: [asked, agreed, to('CANCELLED')],
    }),
    stage: 'cancelledByPro',
    CUSTOMER: [
      'Ramesh cancelled this booking',
      'Nothing is booked now. Choose another pro or time.',
      'Cancelled by Ramesh',
    ],
    PROVIDER: [
      'You cancelled this booking',
      'Kavitha can see it’s off, and the time is open again.',
      'Cancelled by you',
    ],
    findPro: true,
    steps: ['Requested', 'Accepted', 'Cancelled'],
  },
  {
    name: 'expired',
    booking: booking({ status: 'EXPIRED', ...EARLIER, timeline: [asked, to('EXPIRED')] }),
    stage: 'expired',
    CUSTOMER: [
      'Ramesh didn’t answer in time',
      'The request expired. Choose another pro or time.',
      'Not answered',
    ],
    PROVIDER: [
      'You didn’t answer in time',
      'The request expired, so nothing is booked.',
      'Not answered',
    ],
    findPro: true,
    steps: ['Requested', 'Expired'],
  },
]

const VIEWERS: BookingViewer[] = ['CUSTOMER', 'PROVIDER']

describe.each(CASES)('a booking that is $name', (row) => {
  it.each(VIEWERS)('tells the %s where it stands and what comes next', (viewer) => {
    const [headline, next, label] = row[viewer]
    const seen = viewer === 'PROVIDER' ? { ...row.booking, ...row.forPro } : row.booking
    const summary = summaryOf(seen, viewer, NOW)

    expect(stageOf(seen, NOW)).toBe(row.stage)
    expect([summary.headline, summary.next]).toEqual([headline, next])
    expect(rowStatus(seen, viewer, NOW).label).toBe(label)
    expect(summary.findPro ?? false).toBe(viewer === 'CUSTOMER' && (row.findPro ?? false))
  })

  it.each(VIEWERS)('shows the %s its progress up to where it is', (viewer) => {
    const name = viewer === 'CUSTOMER' ? 'Your review' : 'Kavitha’s review'
    expect(progressOf(row.booking, viewer, NOW).map((step) => step.label)).toEqual(
      row.steps.map((label) => (label === 'review' ? name : label))
    )
  })
})

describe('the start and end of the booked time', () => {
  const job = booking({ status: 'CONFIRMED', timeline: [asked, agreed] })
  const start = Date.parse(job.scheduledStart)
  const end = Date.parse(job.scheduledEnd)

  it('belong to the time running and the time passed', () => {
    expect([start - 1, start, end - 1, end].map((now) => stageOf(job, now))).toEqual([
      'confirmed',
      'underway',
      'underway',
      'passed',
    ])
  })
})

describe('a booking called off after its start time', () => {
  const late = (by: 'CUSTOMER' | 'PROVIDER') =>
    booking({
      status: 'CANCELLED',
      ...EARLIER,
      cancellation: { by },
      timeline: [asked, agreed, to('CANCELLED')],
    })

  it('doesn’t tell the pro that the time is open again', () => {
    expect(summaryOf(late('CUSTOMER'), 'PROVIDER', NOW).next).toBe('Nothing for you to do.')
    expect(summaryOf(late('PROVIDER'), 'PROVIDER', NOW).next).toBe('Kavitha can see it’s off.')
  })
})

describe('the row of a job the customer can review', () => {
  it('asks for the review', () => {
    expect(rowStatus(booking({ ...completed, canReview: true }), 'CUSTOMER', NOW)).toEqual({
      label: 'Leave a review',
      tone: 'signal',
    })
  })
})

describe('a request whose start has passed but the expiry job has not closed', () => {
  const lapsed = booking({ ...EARLIER })

  it('already reads as unanswered', () => {
    expect(summaryOf(lapsed, 'CUSTOMER', NOW).headline).toBe('Ramesh didn’t answer in time')
    expect(progressOf(lapsed, 'CUSTOMER', NOW).at(-1)).toMatchObject({
      label: 'Expired',
      state: 'ended',
      at: undefined,
    })
  })
})

describe('progress', () => {
  it('dates what happened and names who the next step waits for', () => {
    expect(progressOf(booking(), 'CUSTOMER', NOW)).toMatchObject([
      { label: 'Requested', state: 'done', at: asked.at },
      { label: 'Accepted', state: 'current', waiting: 'Waiting for Ramesh' },
      { label: 'Job done', state: 'next' },
      { label: 'Your review', state: 'next' },
    ])
    expect(progressOf(booking(), 'PROVIDER', NOW)[1]).toMatchObject({ waiting: 'Waiting for you' })
  })

  it('ends on the date it fell through', () => {
    const declined = booking({ status: 'DECLINED', timeline: [asked, to('DECLINED')] })

    expect(progressOf(declined, 'CUSTOMER', NOW)).toMatchObject([
      { state: 'done' },
      { label: 'Declined', state: 'ended', at: '2026-12-21T10:00:00Z' },
    ])
  })

  it('waits for the customer’s review once the job is done', () => {
    expect(progressOf(booking(completed), 'PROVIDER', NOW).at(-1)).toMatchObject({
      state: 'current',
      waiting: 'Waiting for Kavitha',
    })
  })
})

describe('a row’s date block', () => {
  const block = (instant: string) => dateBlock(instant, 'Asia/Kolkata', new Date(NOW))

  it('always names the month, and says today', () => {
    expect(block('2026-12-25T04:30:00Z')).toEqual({
      weekday: 'Fri',
      day: '25',
      month: 'Dec',
      today: false,
    })
    expect(block('2026-12-23T04:30:00Z')).toMatchObject({
      weekday: 'Today',
      month: 'Dec',
      today: true,
    })
  })

  it('has no room for the year', () => {
    expect(block('2027-01-02T04:30:00Z').month).toBe('Jan')
    expect(block('2025-12-25T04:30:00Z').month).toBe('Dec')
  })

  it('reads the date in the booking’s own zone', () => {
    // 11 pm UTC on the 24th is already the 25th in India.
    expect(block('2026-12-24T23:00:00Z').day).toBe('25')
  })
})
