import { focusManager, onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { discoveryKeys } from '@/features/discovery/api'
import { startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, page, problem, server } from '@/test/server'
import type { Booking, BookingGroup, BookingStatus } from './api'

const ID = '40000000-0000-4000-8000-000000000001'
const AT = '2026-12-28T04:30:00Z'

function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: ID,
    status: 'REQUESTED',
    scheduledStart: AT,
    scheduledEnd: '2026-12-28T05:30:00Z',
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
    note: 'The tap is under the sink',
    pro: { id: 'p1', displayName: 'Ravi Kumar' },
    customer: { id: 'c1', displayName: 'Asha Rao' },
    createdAt: '2026-12-20T10:00:00Z',
    timeline: [{ status: 'REQUESTED', at: '2026-12-20T10:00:00Z' }],
    actions: ['ACCEPT', 'DECLINE'],
    canReview: false,
    canReply: false,
    ...overrides,
  }
}

function moved(status: BookingStatus, overrides: Partial<Booking> = {}): Booking {
  return booking({
    status,
    actions: [],
    timeline: [
      { status: 'REQUESTED', at: '2026-12-20T10:00:00Z' },
      { status, at: '2026-12-21T10:00:00Z' },
    ],
    ...overrides,
  })
}

const pro = () => startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
const customer = () => startSession(authResponse())

/**
 * Serves one booking from a mutable store, so lists, counts and detail all follow whatever the
 * last action did to it.
 */
function store(initial: Booking) {
  const state = { current: initial, calls: [] as { action: string; body: unknown }[] }
  const inGroup = (group: string | null) => {
    const { status } = state.current
    const groups: Partial<Record<BookingStatus, BookingGroup>> = {
      REQUESTED: 'REQUESTED',
      CONFIRMED: 'UPCOMING',
    }
    return (groups[status] ?? 'PAST') === group
  }
  server.use(
    http.get('*/api/v1/bookings', ({ request }) => {
      const group = new URL(request.url).searchParams.get('group')
      return HttpResponse.json(page(inGroup(group) ? [state.current] : []))
    }),
    http.get('*/api/v1/bookings/counts', () =>
      HttpResponse.json({
        requested: state.current.status === 'REQUESTED' ? 1 : 0,
        upcoming: state.current.status === 'CONFIRMED' ? 1 : 0,
        awaitingCompletion: 0,
      })
    ),
    http.get('*/api/v1/bookings/:id', () => HttpResponse.json(state.current))
  )
  return state
}

/** Answers `action` by replacing the stored booking with `next`, recording what was sent. */
function answer(state: ReturnType<typeof store>, action: string, next: () => Booking) {
  server.use(
    http.post(`*/api/v1/bookings/:id/${action}`, async ({ request }) => {
      const text = await request.text()
      state.calls.push({ action, body: text ? JSON.parse(text) : undefined })
      state.current = next()
      return HttpResponse.json(state.current)
    })
  )
}

/** Answers `action` with a 409 because the other side got there first. */
function refuse(state: ReturnType<typeof store>, action: string, detail: string, now: Booking) {
  server.use(
    http.post(`*/api/v1/bookings/:id/${action}`, () => {
      state.current = now
      return problem(409, detail)
    })
  )
}

describe('the pro dashboard', () => {
  beforeEach(pro)

  it('shows an incoming request with what’s needed to answer it, and accepts it in one tap', async () => {
    const state = store(booking())
    answer(state, 'accept', () => moved('CONFIRMED', { actions: ['CANCEL'] }))
    const { user } = renderApp('/pro/dashboard')

    const requests = await screen.findByRole('region', { name: /New requests/ })
    const card = await within(requests).findByRole('article', { name: 'Fix a leaking tap' })
    for (const text of [/₹499/, /12 Marine Drive/, /The tap is under the sink/, /for Asha Rao/]) {
      expect(within(card).getByText(text)).toBeInTheDocument()
    }
    expect(await screen.findByText('1 request to answer')).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Accept' }))

    const upcoming = screen.getByRole('region', { name: /Upcoming jobs/ })
    expect(
      await within(upcoming).findByRole('article', { name: 'Fix a leaking tap' })
    ).toBeInTheDocument()
    expect(await within(requests).findByText('No requests waiting')).toBeInTheDocument()
    expect(await screen.findByText('1 upcoming job')).toBeInTheDocument()
    expect(screen.getByText(/Accepted\. Asha is booked/)).toBeInTheDocument()
    expect(within(requests).getByRole('heading', { name: /New requests/ })).toHaveFocus()
  })

  it('declines with an optional note after confirming, and returns focus on backing out', async () => {
    const state = store(booking())
    answer(state, 'decline', () => moved('DECLINED', { declineNote: 'Fully booked' }))
    const { user } = renderApp('/pro/dashboard')

    const decline = await screen.findByRole('button', { name: 'Decline' })
    await user.click(decline)
    const dialog = screen.getByRole('dialog', { name: 'Decline this request?' })
    expect(within(dialog).getByLabelText('Note to Asha (optional)')).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(decline).toHaveFocus())
    expect(state.calls).toEqual([])

    await user.click(decline)
    await user.type(screen.getByLabelText('Note to Asha (optional)'), 'Fully booked')
    await user.click(screen.getByRole('button', { name: 'Decline request' }))

    expect(await screen.findByText('Request declined.')).toBeInTheDocument()
    expect(state.calls).toEqual([{ action: 'decline', body: { note: 'Fully booked' } }])
    expect(await screen.findByText('No requests waiting')).toBeInTheDocument()
  })

  it('explains a request the customer withdrew first, and refreshes', async () => {
    const state = store(booking())
    refuse(
      state,
      'accept',
      'This booking was cancelled, so it can’t be accepted.',
      moved('CANCELLED')
    )
    const { user } = renderApp('/pro/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Accept' }))

    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('This booking was cancelled, so it can’t be accepted.')
    expect(notice).toHaveFocus()
    expect(await screen.findByText('No requests waiting')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
  })
})

describe('a booking’s page', () => {
  it('requires a reason before the pro can cancel', async () => {
    pro()
    const state = store(booking({ status: 'CONFIRMED', actions: ['CANCEL'] }))
    answer(state, 'cancel', () =>
      moved('CANCELLED', { cancellation: { by: 'PROVIDER', reason: 'Van broke down' } })
    )
    const { user } = renderApp(`/pro/bookings/${ID}`)

    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    const dialog = screen.getByRole('dialog', { name: 'Cancel this booking?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel booking' }))

    const reason = within(dialog).getByLabelText('Reason for Asha')
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Tell the customer why you’re cancelling'
    )
    expect(reason).toHaveFocus()
    expect(reason).toHaveAttribute('aria-invalid', 'true')
    expect(state.calls).toEqual([])

    await user.type(reason, 'Van broke down')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel booking' }))

    expect(await screen.findByText('Cancelled by you')).toBeInTheDocument()
    expect(screen.getByText('Van broke down')).toBeInTheDocument()
    expect(state.calls).toEqual([
      { action: 'cancel', body: { reason: 'Van broke down', expectedStatus: 'CONFIRMED' } },
    ])
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Fix a leaking tap' })).toHaveFocus()
    )
  })

  it('lets the customer withdraw a request without giving a reason', async () => {
    customer()
    const state = store(booking({ actions: ['CANCEL'] }))
    answer(state, 'cancel', () => moved('CANCELLED', { cancellation: { by: 'CUSTOMER' } }))
    const { user } = renderApp(`/bookings/${ID}`)

    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }))
    const dialog = screen.getByRole('dialog', { name: 'Withdraw this request?' })
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw request' }))

    expect(await screen.findByText('Cancelled by you')).toBeInTheDocument()
    expect(state.calls).toEqual([{ action: 'cancel', body: { expectedStatus: 'REQUESTED' } }])
  })

  it('says so when the pro accepted while the customer was withdrawing', async () => {
    customer()
    const state = store(booking({ actions: ['CANCEL'] }))
    const detail = 'The pro confirmed this booking while you were looking at it.'
    refuse(state, 'cancel', detail, moved('CONFIRMED', { actions: ['CANCEL'] }))
    const { user } = renderApp(`/bookings/${ID}`)

    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Withdraw request' })
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(detail)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
    expect(screen.getByText('Accepted')).toBeInTheDocument()
  })

  it('shows the customer the same status and timeline, with the pro’s note and no actions', async () => {
    customer()
    store(moved('DECLINED', { declineNote: 'Fully booked that week' }))
    renderApp(`/bookings/${ID}`)

    expect(await screen.findByText('Fully booked that week')).toBeInTheDocument()
    const history = screen.getByRole('region', { name: 'What’s happened' })
    expect(
      within(history)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual([expect.stringContaining('Request sent'), expect.stringContaining('Declined')])
    expect(
      screen.queryByRole('button', { name: /Accept|Decline|Cancel|Withdraw/ })
    ).not.toBeInTheDocument()
  })
})

describe('the customer’s bookings', () => {
  beforeEach(customer)

  it('groups them with a count, and says what each empty group is for', async () => {
    store(booking({ actions: ['CANCEL'] }))
    renderApp('/bookings')

    const requested = await screen.findByRole('region', { name: /Requested/ })
    expect(await within(requested).findByRole('link', { name: /leaking tap/ })).toBeInTheDocument()
    expect(within(requested).getByRole('heading', { level: 2 })).toHaveTextContent('Requested1')
    expect(await screen.findByText('Nothing coming up')).toBeInTheDocument()
    expect(screen.getByText('No past bookings yet')).toBeInTheDocument()
  })

  it('invites a customer with none to find a pro', async () => {
    server.use(http.get('*/api/v1/bookings', () => HttpResponse.json(page([]))))
    renderApp('/bookings')

    expect(await screen.findByRole('heading', { name: 'No bookings yet' })).toBeInTheDocument()
  })
})

/** Lets the refresh interval come round. */
const nextRefresh = () => act(() => vi.advanceTimersByTimeAsync(30_000))

describe('screens left open', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  afterEach(() => {
    vi.useRealTimers()
    focusManager.setFocused(undefined)
  })

  it('brings in a new request and its count without a reload', async () => {
    pro()
    const state = store(moved('EXPIRED'))
    renderApp('/pro/dashboard')
    expect(await screen.findByText('No requests waiting')).toBeInTheDocument()

    state.current = booking()
    await nextRefresh()

    expect(await screen.findByRole('article', { name: 'Fix a leaking tap' })).toBeInTheDocument()
    expect(screen.getByText('1 request to answer')).toBeInTheDocument()
  })

  it('follows a booking while the tab is visible, until its status is final', async () => {
    customer()
    const state = store(booking({ actions: ['CANCEL'] }))
    let reads = 0
    server.use(
      http.get('*/api/v1/bookings/:id', () => {
        reads += 1
        return HttpResponse.json(state.current)
      })
    )
    renderApp(`/bookings/${ID}`)
    expect(await screen.findByText('Request sent')).toBeInTheDocument()

    focusManager.setFocused(false)
    state.current = moved('CONFIRMED', { actions: ['CANCEL'] })
    await nextRefresh()
    expect(reads).toBe(1)

    focusManager.setFocused(true)
    await nextRefresh()
    expect(await screen.findByText('Accepted')).toBeInTheDocument()

    state.current = moved('COMPLETED')
    await nextRefresh()
    expect((await screen.findAllByText('Completed')).length).toBeGreaterThan(0)
    const last = reads
    await nextRefresh()
    await nextRefresh()
    expect(reads).toBe(last)
  })

  it('keeps a cancel dialog, its text and the status it opened on when the job moves away', async () => {
    pro()
    const state = store(booking({ status: 'CONFIRMED', actions: ['CANCEL'] }))
    refuse(
      state,
      'cancel',
      'This booking was cancelled, so it can’t be cancelled.',
      moved('CANCELLED')
    )
    let sent: unknown
    const { user } = renderApp('/pro/dashboard')
    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    await user.type(screen.getByLabelText('Reason for Asha'), 'Van broke down')

    state.current = moved('CANCELLED')
    await nextRefresh()
    expect(await screen.findByText('No upcoming jobs')).toBeInTheDocument()

    const dialog = screen.getByRole('dialog', { name: 'Cancel this booking?' })
    expect(within(dialog).getByLabelText('Reason for Asha')).toHaveValue('Van broke down')

    server.use(
      http.post('*/api/v1/bookings/:id/cancel', async ({ request }) => {
        sent = await request.json()
        return problem(409, 'This booking was cancelled, so it can’t be cancelled.')
      })
    )
    await user.click(within(dialog).getByRole('button', { name: 'Cancel booking' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This booking was cancelled')
    expect(sent).toEqual({ reason: 'Van broke down', expectedStatus: 'CONFIRMED' })
  })

  it('drops the “request sent” banner once the request is answered', async () => {
    customer()
    const state = store(booking({ actions: ['CANCEL'] }))
    const { router } = renderApp('/bookings')
    await screen.findByRole('heading', { name: 'Your bookings' })
    await act(() => router.navigate(`/bookings/${ID}`, { state: { justBooked: true } }))
    expect(await screen.findByText('Request sent to Ravi')).toBeInTheDocument()

    state.current = moved('DECLINED')
    await nextRefresh()

    await waitFor(() => expect(screen.queryByText('Request sent to Ravi')).not.toBeInTheDocument())
    expect(screen.queryByText(/time is held/)).not.toBeInTheDocument()
  })
})

describe('when the connection or a refresh fails', () => {
  afterEach(() => onlineManager.setOnline(true))

  it('fails a cancel at once when offline, and never sends it later', async () => {
    customer()
    store(booking({ actions: ['CANCEL'] }))
    let attempts = 0
    server.use(
      http.post('*/api/v1/bookings/:id/cancel', () => {
        attempts += 1
        return HttpResponse.error()
      })
    )
    const { user } = renderApp(`/bookings/${ID}`)
    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }))
    onlineManager.setOnline(false)
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw request' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'SnapServe couldn’t be reached'
    )
    expect(within(dialog).getByRole('button', { name: 'Keep request' })).toBeEnabled()

    await act(async () => onlineManager.setOnline(true))
    await user.click(within(dialog).getByRole('button', { name: 'Keep request' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(attempts).toBe(1)
  })

  it('doesn’t call a page up to date until it has been refreshed, and holds its buttons', async () => {
    customer()
    const state = store(booking({ actions: ['CANCEL'] }))
    let down = false
    server.use(
      http.get('*/api/v1/bookings/:id', () =>
        down ? problem(500, 'Down') : HttpResponse.json(state.current)
      ),
      http.post('*/api/v1/bookings/:id/cancel', () => {
        down = true
        state.current = moved('CONFIRMED', { actions: ['CANCEL'] })
        return problem(409, 'The pro confirmed this booking while you were looking at it.')
      })
    )
    const { user } = renderApp(`/bookings/${ID}`)
    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Withdraw request' })
    )

    const notice = await screen.findByRole('alert')
    await waitFor(() => expect(notice).toHaveTextContent('couldn’t be refreshed'))
    expect(notice).not.toHaveTextContent('up to date.')
    expect(screen.getByRole('button', { name: 'Withdraw request' })).toBeDisabled()

    down = false
    await user.click(within(notice).getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(notice).toHaveTextContent('What you see below is up to date.'))
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeEnabled()
  })
})

describe('after an action', () => {
  beforeEach(pro)

  it.each([
    ['decline', booking(), 'Decline', 'Decline request'],
    [
      'cancel',
      booking({ status: 'CONFIRMED', actions: ['CANCEL'] }),
      'Cancel booking',
      'Cancel booking',
    ],
  ])('marks the pro’s free times stale after a %s', async (action, initial, open, confirm) => {
    const state = store(initial)
    answer(state, action, () => moved(action === 'cancel' ? 'CANCELLED' : 'DECLINED'))
    const { user, queryClient } = renderApp(`/pro/bookings/${ID}`)
    const slots = discoveryKeys.slots('p1', 60)
    queryClient.setQueryData(slots, { days: [] })

    await user.click(await screen.findByRole('button', { name: open }))
    const reason = screen.queryByLabelText('Reason for Asha')
    if (reason) await user.type(reason, 'Van broke down')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: confirm }))

    await waitFor(() => expect(queryClient.getQueryState(slots)?.isInvalidated).toBe(true))
  })

  it('keeps focus on the page when the last job to wrap up leaves its section', async () => {
    const state = store(booking({ status: 'CONFIRMED', actions: ['COMPLETE'] }))
    server.use(
      http.get('*/api/v1/bookings', ({ request }) => {
        const group = new URL(request.url).searchParams.get('group')
        const waiting = group === 'TO_COMPLETE' && state.current.status === 'CONFIRMED'
        return HttpResponse.json(page(waiting ? [state.current] : []))
      })
    )
    answer(state, 'complete', () => moved('COMPLETED'))
    const { user } = renderApp('/pro/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Mark completed' }))

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: /To wrap up/ })).not.toBeInTheDocument()
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Hi Ravi Kumar' })).toHaveFocus()
  })
})
