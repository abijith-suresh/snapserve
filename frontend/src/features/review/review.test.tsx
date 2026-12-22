import { onlineManager } from '@tanstack/react-query'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Booking } from '@/features/booking/api'
import { discoveryKeys } from '@/features/discovery/api'
import { startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, page, problem, server } from '@/test/server'
import type { BookingReview, MyReview } from './api'

const ID = '40000000-0000-4000-8000-000000000001'
const PRO_ID = '7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002'

function completed(overrides: Partial<Booking> = {}): Booking {
  return {
    id: ID,
    status: 'COMPLETED',
    scheduledStart: '2026-12-10T04:30:00Z',
    scheduledEnd: '2026-12-10T05:30:00Z',
    durationMinutes: 60,
    timeZone: 'Asia/Kolkata',
    service: {
      offeringId: '30000000-0000-4000-8000-000000000001',
      title: 'Fix a leaking tap',
      category: { slug: 'plumbing', name: 'Plumbing' },
      pricingType: 'FIXED',
      unitPrice: 499,
      currency: 'INR',
    },
    price: { amount: 499, currency: 'INR', estimate: false },
    address: { line1: '12 Marine Drive', city: 'Kochi', postalCode: '682001' },
    pro: { id: PRO_ID, displayName: 'Ravi Kumar' },
    customer: { id: 'c1', displayName: 'Asha Rao' },
    createdAt: '2026-12-01T10:00:00Z',
    timeline: [{ status: 'COMPLETED', at: '2026-12-10T06:00:00Z' }],
    actions: [],
    canReview: false,
    canReply: false,
    ...overrides,
  }
}

function review(overrides: Partial<BookingReview> = {}): BookingReview {
  return {
    id: '50000000-0000-4000-8000-000000000001',
    rating: 4,
    comment: 'Quick and tidy',
    createdAt: '2026-12-11T10:00:00Z',
    hidden: false,
    ...overrides,
  }
}

const customer = () => startSession(authResponse())
const pro = () =>
  startSession(authResponse({ id: PRO_ID, role: 'PROVIDER', displayName: 'Ravi Kumar' }))

/** Serves one booking from a mutable store, and records what was posted to it. */
function store(initial: Booking) {
  const state = { current: initial, sent: [] as unknown[] }
  server.use(
    http.get('*/api/v1/bookings/:id', () => HttpResponse.json(state.current)),
    http.get('*/api/v1/bookings/counts', () =>
      HttpResponse.json({ requested: 0, upcoming: 0, awaitingCompletion: 0 })
    ),
    http.get('*/api/v1/bookings', ({ request }) => {
      const past = new URL(request.url).searchParams.get('group') === 'PAST'
      return HttpResponse.json(page(past ? [state.current] : []))
    })
  )
  return state
}

function acceptReview(state: ReturnType<typeof store>) {
  server.use(
    http.post('*/api/v1/bookings/:id/review', async ({ request }) => {
      const body = (await request.json()) as { rating: number; comment?: string }
      state.sent.push(body)
      const posted = review({ rating: body.rating, comment: body.comment })
      state.current = { ...state.current, review: posted, canReview: false }
      return HttpResponse.json(posted, { status: 201 })
    })
  )
}

const stars = (name: string) => screen.getByRole('radio', { name })
const commentBox = () => screen.getByLabelText('Tell others about the job (optional)')
const post = () => screen.getByRole('button', { name: 'Post review' })

describe('reviewing a completed job', () => {
  beforeEach(customer)
  afterEach(() => onlineManager.setOnline(true))

  it('asks for a rating, then shows the posted review in place', async () => {
    const state = store(completed({ canReview: true }))
    acceptReview(state)
    const { user, queryClient } = renderApp(`/bookings/${ID}`)
    queryClient.setQueryData(discoveryKeys.provider(PRO_ID), {})

    await screen.findByRole('heading', { name: 'How did Ravi do?' })
    await user.click(post())
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a star rating')
    expect(stars('1 star, poor')).toHaveFocus()
    expect(state.sent).toEqual([])

    await user.click(stars('5 stars, excellent'))
    await user.type(commentBox(), '  Lovely work ')
    expect(screen.getByText(/14 \/ 1000/)).toBeInTheDocument()
    await user.click(post())

    const heading = await screen.findByRole('heading', { name: 'Your review' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByText('Lovely work')).toBeInTheDocument()
    expect(screen.getByText('Rated 5 out of 5')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Post review' })).not.toBeInTheDocument()
    expect(state.sent).toEqual([{ rating: 5, comment: 'Lovely work' }])
    // The pro's public page is out of date now.
    expect(queryClient.getQueryState(discoveryKeys.provider(PRO_ID))?.isInvalidated).toBe(true)
  })

  it('leaves a blank comment out', async () => {
    const state = store(completed({ canReview: true }))
    acceptReview(state)
    const { user } = renderApp(`/bookings/${ID}`)

    await user.click(await screen.findByRole('radio', { name: '3 stars, good' }))
    await user.type(commentBox(), '   ')
    await user.click(post())

    await screen.findByRole('heading', { name: 'Your review' })
    expect(state.sent).toEqual([{ rating: 3 }])
  })

  it('shows the review posted from another tab instead of the form', async () => {
    const state = store(completed({ canReview: true }))
    server.use(
      http.post('*/api/v1/bookings/:id/review', () => {
        state.current = completed({ review: review({ comment: 'From the other tab' }) })
        return problem(409, 'You’ve already reviewed this job.')
      })
    )
    const { user } = renderApp(`/bookings/${ID}`)

    await user.click(await screen.findByRole('radio', { name: '2 stars, fair' }))
    await user.click(post())

    expect(await screen.findByText('From the other tab')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('You’ve already reviewed this job.')
    expect(screen.queryByRole('button', { name: 'Post review' })).not.toBeInTheDocument()
  })

  it('keeps what was typed when the network fails, and fails at once when offline', async () => {
    store(completed({ canReview: true }))
    server.use(http.post('*/api/v1/bookings/:id/review', () => HttpResponse.error()))
    const { user } = renderApp(`/bookings/${ID}`)

    await user.click(await screen.findByRole('radio', { name: '4 stars, very good' }))
    await user.type(commentBox(), 'Worth keeping')
    onlineManager.setOnline(false)
    await user.click(post())

    expect(await screen.findByRole('alert')).toHaveTextContent('SnapServe couldn’t be reached')
    expect(commentBox()).toHaveValue('Worth keeping')
    expect(stars('4 stars, very good')).toBeChecked()
    expect(post()).toBeEnabled()
  })

  it('prompts from the bookings list only while unreviewed', async () => {
    store(completed({ canReview: true }))
    renderApp('/bookings')

    const row = await screen.findByRole('link', { name: /Fix a leaking tap/ })
    expect(within(row).getByText('Leave a review')).toBeInTheDocument()
  })

  it('shows a hidden review as hidden', async () => {
    store(completed({ review: review({ hidden: true }) }))
    renderApp(`/bookings/${ID}`)

    expect(await screen.findByText(/SnapServe has hidden this review/)).toBeInTheDocument()
  })
})

describe('replying to a review', () => {
  beforeEach(pro)
  afterEach(() => onlineManager.setOnline(true))

  const replyBox = () => screen.getByLabelText('Your public reply to Asha')
  const send = () => screen.getByRole('button', { name: 'Post reply' })
  const withReply = () =>
    review({ reply: { body: 'Thank you!', createdAt: '2026-12-12T10:00:00Z' } })

  it('replies once from the booking page', async () => {
    const state = store(completed({ review: review(), canReply: true }))
    server.use(
      http.post('*/api/v1/bookings/:id/review/reply', async ({ request }) => {
        state.sent.push(await request.json())
        state.current = completed({ review: withReply() })
        return HttpResponse.json(withReply(), { status: 201 })
      })
    )
    const { user } = renderApp(`/pro/bookings/${ID}`)

    await screen.findByRole('heading', { name: 'Asha’s review' })
    await user.click(send())
    expect(screen.getByRole('alert')).toHaveTextContent('Write a reply before posting')
    await user.type(replyBox(), ' Thank you! ')
    await user.click(send())

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Post reply' })).not.toBeInTheDocument()
    )
    expect(screen.getByText('Thank you!')).toBeInTheDocument()
    expect(state.sent).toEqual([{ body: 'Thank you!' }])
  })

  it('keeps the reply when the network is down', async () => {
    store(completed({ review: review(), canReply: true }))
    server.use(http.post('*/api/v1/bookings/:id/review/reply', () => HttpResponse.error()))
    const { user } = renderApp(`/pro/bookings/${ID}`)

    await screen.findByRole('heading', { name: 'Asha’s review' })
    await user.type(replyBox(), 'Still here')
    onlineManager.setOnline(false)
    await user.click(send())

    expect(await screen.findByRole('alert')).toHaveTextContent('SnapServe couldn’t be reached')
    expect(replyBox()).toHaveValue('Still here')
  })

  it('lists every review with unanswered ones marked, and replies inline', async () => {
    const mine = (bookingId: string, overrides: Partial<MyReview> = {}): MyReview => ({
      bookingId,
      customerName: 'Asha Rao',
      serviceTitle: 'Fix a leaking tap',
      scheduledStart: '2026-12-10T04:30:00Z',
      timeZone: 'Asia/Kolkata',
      review: review(),
      ...overrides,
    })
    let items = [mine(ID), mine('other', { customerName: 'Vik Nair', review: withReply() })]
    server.use(
      http.get('*/api/v1/providers/me/reviews', ({ request }) => {
        const only = new URL(request.url).searchParams.get('needsReply') === 'true'
        return HttpResponse.json(page(only ? items.filter((item) => !item.review.reply) : items))
      }),
      http.post('*/api/v1/bookings/:id/review/reply', () => {
        items = items.map((item) => ({ ...item, review: withReply() }))
        return HttpResponse.json(withReply(), { status: 201 })
      })
    )
    const { user } = renderApp('/pro/reviews')

    expect(await screen.findByText('1 review is waiting for your reply.')).toBeInTheDocument()
    const waiting = screen.getByRole('article', { name: 'Asha Rao' })
    expect(within(waiting).getByText('Needs a reply')).toBeInTheDocument()
    const answered = screen.getByRole('article', { name: 'Vik Nair' })
    expect(within(answered).queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument()

    await user.click(within(waiting).getByRole('button', { name: 'Reply' }))
    expect(replyBox()).toHaveFocus()
    await user.type(replyBox(), 'Thank you!')
    await user.click(send())

    expect(await screen.findByText(/all caught up/)).toBeInTheDocument()
    expect(screen.queryByText('Needs a reply')).not.toBeInTheDocument()
  })

  it('shows a reply before the list is fetched again, and keeps focus when the card leaves', async () => {
    const item: MyReview = {
      bookingId: ID,
      customerName: 'Asha Rao',
      serviceTitle: 'Fix a leaking tap',
      scheduledStart: '2026-12-10T04:30:00Z',
      timeZone: 'Asia/Kolkata',
      review: review(),
    }
    let replied = false
    let release = () => {
      // Replaced by the promise below.
    }
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.get('*/api/v1/providers/me/reviews', async () => {
        if (!replied) return HttpResponse.json(page([item]))
        await held
        // Moved past the loaded page by the reorder.
        return HttpResponse.json(page([]))
      }),
      http.post('*/api/v1/bookings/:id/review/reply', () => {
        replied = true
        return HttpResponse.json(withReply(), { status: 201 })
      })
    )
    const { user } = renderApp('/pro/reviews')

    await user.click(await screen.findByRole('button', { name: 'Reply' }))
    await user.type(replyBox(), 'Thank you!')
    await user.click(send())

    // The refetch is still held back, and the card already reads as answered.
    const heading = await screen.findByRole('heading', { name: 'Asha Rao' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByText('Thank you!')).toBeInTheDocument()
    expect(screen.queryByText('Needs a reply')).not.toBeInTheDocument()
    expect(screen.getByText(/all caught up/)).toBeInTheDocument()

    release()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Your reviews' })).toHaveFocus())
  })

  it('counts the waiting reviews on the dashboard', async () => {
    store(completed())
    server.use(
      http.get('*/api/v1/providers/me/reviews', () =>
        HttpResponse.json(page([], { totalItems: 2 }))
      )
    )
    renderApp('/pro/dashboard')

    expect(await screen.findByText('2 reviews are waiting for your reply.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reply to reviews' })).toHaveAttribute(
      'href',
      '/pro/reviews'
    )
  })
})
