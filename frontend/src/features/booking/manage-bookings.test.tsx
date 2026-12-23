import { focusManager, onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { discoveryKeys } from '@/features/discovery/api'
import { startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import {
  authResponse,
  HttpResponse,
  http,
  offering,
  page,
  problem,
  server,
  workingHours,
} from '@/test/server'
import type { Booking, BookingGroup, BookingStatus } from './api'

const ID = '40000000-0000-4000-8000-000000000001'
// Far enough ahead that a request stays unanswered and a confirmed job stays to come.
const AT = '2099-01-05T04:30:00Z'

function booking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: ID,
    status: 'REQUESTED',
    scheduledStart: AT,
    scheduledEnd: '2099-01-05T05:30:00Z',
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
    const groups: Partial<Record<BookingStatus, BookingGroup[]>> = {
      REQUESTED: ['OPEN', 'REQUESTED'],
      CONFIRMED: ['OPEN', 'UPCOMING'],
    }
    return (groups[state.current.status] ?? ['PAST']).includes(group as BookingGroup)
  }
  server.use(
    http.get('*/api/v1/bookings', ({ request }) => {
      const group = new URL(request.url).searchParams.get('group')
      return HttpResponse.json(page(inGroup(group) ? [state.current] : []))
    }),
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

  it('shows a request with only what’s needed to decide, and accepts it from the row', async () => {
    const state = store(booking())
    answer(state, 'accept', () => moved('CONFIRMED', { actions: ['CANCEL'] }))
    const { user } = renderApp('/pro/dashboard')

    const needs = await screen.findByRole('region', { name: 'Needs you' })
    const row = within(needs).getByRole('article', { name: 'Fix a leaking tap' })
    expect(within(row).getByRole('link')).toHaveAccessibleDescription(
      'Monday 5 January 2099, Asha Rao, 10:00 am Waiting for you ₹499'
    )
    for (const detail of [/Marine Drive/, /under the sink/, /Details/]) {
      expect(within(row).queryByText(detail)).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: /Cancel/ })).not.toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: 'Accept' }))

    const next = await screen.findByRole('region', { name: 'Next jobs' })
    const job = await within(next).findByRole('article', { name: 'Fix a leaking tap' })
    expect(within(job).getByText('Confirmed')).toBeInTheDocument()
    expect(within(job).queryByRole('button')).not.toBeInTheDocument()
    expect(within(needs).getByText('Nothing needs you right now.')).toBeInTheDocument()
    expect(screen.getByText(/Accepted\. Asha is booked/)).toBeInTheDocument()
    expect(within(needs).getByRole('heading', { name: 'Needs you' })).toHaveFocus()
  })

  it('opens the booking from its row, by pointer or keyboard, without nesting the buttons', async () => {
    store(booking())
    const { user, router } = renderApp('/pro/dashboard')

    const link = await screen.findByRole('link', { name: 'Fix a leaking tap' })
    expect(within(link).queryByRole('button')).not.toBeInTheDocument()
    // The link is stretched over the whole row, so the buttons have to sit above it.
    const accept = screen.getByRole('button', { name: 'Accept' })
    expect(accept.closest('.relative')).toHaveClass('z-10')
    link.focus()
    await user.keyboard('{Enter}')

    await waitFor(() => expect(router.state.location.pathname).toBe(`/pro/bookings/${ID}`))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fix a leaking tap' })
    ).toBeInTheDocument()
  })

  it('lists requests, then passed jobs, then only the next few jobs and a way to all', async () => {
    const job = (id: string, title: string, start: string, overrides: Partial<Booking> = {}) =>
      booking({
        id: `40000000-0000-4000-8000-00000000000${id}`,
        scheduledStart: start,
        scheduledEnd: start,
        service: { ...booking().service, title },
        ...overrides,
      })
    const confirmed = { status: 'CONFIRMED' as const, actions: ['CANCEL' as const] }
    const groups: Record<string, Booking[]> = {
      REQUESTED: [
        job('1', 'Sooner request', '2099-01-05T04:30:00Z'),
        job('2', 'Later request', '2099-01-07T04:30:00Z'),
      ],
      TO_COMPLETE: [
        job('3', 'Passed job', '2020-01-06T04:30:00Z', {
          status: 'CONFIRMED',
          actions: ['COMPLETE', 'CANCEL'],
        }),
      ],
      UPCOMING: [
        job('4', 'First job', '2099-01-05T04:30:00Z', confirmed),
        job('5', 'Second job', '2099-01-05T08:30:00Z', confirmed),
      ],
    }
    const sizes: Record<string, string | null> = {}
    server.use(
      http.get('*/api/v1/bookings', ({ request }) => {
        const query = new URL(request.url).searchParams
        const group = query.get('group') ?? ''
        sizes[group] = query.get('size')
        return HttpResponse.json(page(groups[group] ?? []))
      }),
      http.get('*/api/v1/providers/me/reviews', () =>
        HttpResponse.json(page([], { totalItems: 1 }))
      )
    )
    renderApp('/pro/dashboard')

    const needs = await screen.findByRole('region', { name: 'Needs you' })
    const items = within(needs).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Sooner request'),
      expect.stringContaining('Later request'),
      expect.stringContaining('Passed job'),
      '1 review is waiting for your reply',
    ])
    const passed = items[2] as HTMLElement
    expect(within(passed).getByText('Not marked done')).toBeInTheDocument()
    expect(within(passed).getByText('Jan')).toBeInTheDocument()
    expect(within(passed).getByRole('button', { name: 'Mark completed' })).toBeInTheDocument()

    const next = screen.getByRole('region', { name: 'Next jobs' })
    expect(
      within(next)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent)
    ).toEqual(['First job', 'Second job'])
    expect(within(next).queryByRole('button')).not.toBeInTheDocument()
    expect(within(next).getByRole('link', { name: 'All bookings' })).toHaveAttribute(
      'href',
      '/pro/bookings'
    )
    expect(sizes.UPCOMING).toBe('3')
  })

  it('has one calm line for a pro with nothing at all', async () => {
    server.use(http.get('*/api/v1/bookings', () => HttpResponse.json(page([]))))
    renderApp('/pro/dashboard')

    expect(await screen.findByText('No requests or jobs right now.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Next jobs' })).not.toBeInTheDocument()
  })

  it('shows one problem that stops bookings, hours before paused services', async () => {
    server.use(
      http.get('*/api/v1/bookings', () => HttpResponse.json(page([]))),
      http.get('*/api/v1/providers/me/offerings', () =>
        HttpResponse.json([offering({ active: false })])
      )
    )
    const { queryClient } = renderApp('/pro/dashboard')

    const link = await screen.findByRole('link', { name: 'Resume a service' })
    expect(link).toHaveAttribute('href', '/settings/services')
    expect(screen.getByText(/All your services are paused/)).toBeInTheDocument()

    server.use(
      http.get('*/api/v1/providers/me/working-hours', () =>
        HttpResponse.json(workingHours({ intervals: [], bookable: false }))
      )
    )
    await act(() => queryClient.refetchQueries())

    expect(await screen.findByRole('link', { name: 'Set your hours' })).toHaveAttribute(
      'href',
      '/settings/hours'
    )
    expect(screen.queryByText(/services are paused/)).not.toBeInTheDocument()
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
    expect(await screen.findByText('No requests or jobs right now.')).toBeInTheDocument()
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
    expect(await screen.findByText('No requests or jobs right now.')).toBeInTheDocument()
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

    const headline = await screen.findByRole('heading', { name: 'You cancelled this booking' })
    expect(screen.getByText('Van broke down')).toBeInTheDocument()
    expect(state.calls).toEqual([
      { action: 'cancel', body: { reason: 'Van broke down', expectedStatus: 'CONFIRMED' } },
    ])
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
    await waitFor(() => expect(headline).toHaveFocus())
  })

  it('lets the customer withdraw a request without giving a reason', async () => {
    customer()
    const state = store(booking({ actions: ['CANCEL'] }))
    answer(state, 'cancel', () => moved('CANCELLED', { cancellation: { by: 'CUSTOMER' } }))
    const { user } = renderApp(`/bookings/${ID}`)

    await user.click(await screen.findByRole('button', { name: 'Withdraw request' }))
    const dialog = screen.getByRole('dialog', { name: 'Withdraw this request?' })
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw request' }))

    expect(
      await screen.findByRole('heading', { name: 'You withdrew this request' })
    ).toBeInTheDocument()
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
    expect(screen.getByRole('heading', { name: 'Ravi is booked' })).toBeInTheDocument()
  })

  it('says where it stands once, with the reason given, and no booking id', async () => {
    customer()
    store(moved('DECLINED', { declineNote: 'Fully booked that week' }))
    renderApp(`/bookings/${ID}`)

    expect(await screen.findByText('Fully booked that week')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: 'Ravi declined this request' })).toHaveLength(1)
    expect(document.body).not.toHaveTextContent(ID.slice(0, 8))
    expect(document.title).not.toContain(ID.slice(0, 8))
    expect(document.body).not.toHaveTextContent(/India time|IST/)
    expect(screen.getByRole('link', { name: 'Find another pro' })).toHaveAttribute('href', '/pros')
    expect(
      screen.queryByRole('button', { name: /Accept|Decline|Cancel|Withdraw/ })
    ).not.toBeInTheDocument()
    const steps = within(screen.getByRole('list', { name: 'Progress' })).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      'Requested, done20 Dec',
      'Declined, ended here21 Dec',
    ])
  })

  it('leads with where it stands, then the action, the progress and the facts', async () => {
    pro()
    store(booking())
    renderApp(`/pro/bookings/${ID}`)

    const headline = await screen.findByRole('heading', {
      name: 'Asha is waiting for your answer',
    })
    const accept = screen.getByRole('button', { name: 'Accept' })
    const progress = screen.getByRole('list', { name: 'Progress' })
    const facts = screen.getByRole('complementary', { name: 'Appointment' })
    const note = screen.getByRole('region', { name: 'Asha’s note' })
    const inOrder = [headline, accept, progress, facts, note]
    for (const [index, element] of inOrder.slice(1).entries()) {
      expect(inOrder[index]?.compareDocumentPosition(element)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING
      )
    }
    expect(within(facts).getByText('Monday 5 January 2099')).toBeInTheDocument()
    expect(within(facts).getByText('₹499')).toBeInTheDocument()
    expect(within(progress).getByText('Waiting for you')).toBeInTheDocument()
    expect(within(progress).getAllByRole('listitem')[1]).toHaveAttribute('aria-current', 'step')
  })

  it.each([
    [
      'Accept',
      booking(),
      'accept',
      'CONFIRMED',
      'Asha is waiting for your answer',
      'You’re booked with Asha',
    ],
    [
      'Decline',
      booking(),
      'decline',
      'DECLINED',
      'Asha is waiting for your answer',
      'You declined this request',
    ],
    [
      'Mark completed',
      booking({
        status: 'CONFIRMED',
        actions: ['COMPLETE'],
        scheduledStart: '2020-01-06T04:30:00Z',
        scheduledEnd: '2020-01-06T05:30:00Z',
      }),
      'complete',
      'COMPLETED',
      'Is this job done?',
      'Job completed',
    ],
  ] as const)(
    'moves focus after %s only once the heading says what came of it',
    async (button, initial, action, status, was, then) => {
      pro()
      const state = store(initial)
      answer(state, action, () => moved(status))
      const { user } = renderApp(`/pro/bookings/${ID}`)
      const press = await screen.findByRole('button', { name: button })
      const headline = screen.getByRole('heading', { name: was })
      const read: (string | null)[] = []
      headline.addEventListener('focus', () => read.push(headline.textContent))

      await user.click(press)
      if (action === 'decline') {
        await user.click(screen.getByRole('button', { name: 'Decline request' }))
      }

      await waitFor(() => expect(headline).toHaveFocus())
      expect(read).toEqual([then])
    }
  )

  it('doesn’t offer a passed job’s time back when the pro cancels it', async () => {
    pro()
    store(
      booking({
        status: 'CONFIRMED',
        actions: ['CANCEL', 'COMPLETE'],
        scheduledStart: '2020-01-06T04:30:00Z',
        scheduledEnd: '2020-01-06T05:30:00Z',
      })
    )
    const { user } = renderApp(`/pro/bookings/${ID}`)

    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }))

    expect(screen.getByRole('dialog')).not.toHaveTextContent('opens up again')
  })

  it('says who has to act on a passed, accepted job', async () => {
    customer()
    store(
      booking({
        status: 'CONFIRMED',
        actions: [],
        scheduledStart: '2020-01-06T04:30:00Z',
        scheduledEnd: '2020-01-06T05:30:00Z',
      })
    )
    renderApp(`/bookings/${ID}`)

    expect(
      await screen.findByRole('heading', { name: 'Ravi hasn’t marked this done yet' })
    ).toBeInTheDocument()
    expect(screen.getByText('You can review it once they do.')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/Awaiting completion|Confirmed/)
  })

  it('gives the customer the pro’s number to call, when the server sends one', async () => {
    customer()
    const state = store(
      booking({
        status: 'CONFIRMED',
        actions: ['CANCEL'],
        pro: { id: 'p1', displayName: 'Ravi Kumar', phone: '+91 98765 43210' },
      })
    )
    const { queryClient } = renderApp(`/bookings/${ID}`)

    const call = await screen.findByRole('link', { name: /^Call Ravi/ })
    expect(call).toHaveAttribute('href', 'tel:+919876543210')
    expect(call).toHaveTextContent('+91 98765 43210')

    state.current = moved('COMPLETED')
    await act(() => queryClient.refetchQueries())

    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /^Call/ })).not.toBeInTheDocument()
    )
    expect(document.body).not.toHaveTextContent('98765')
  })

  it('offers the pro the customer’s number beside marking the job completed', async () => {
    pro()
    store(
      booking({
        status: 'CONFIRMED',
        actions: ['CANCEL', 'COMPLETE'],
        scheduledStart: '2020-01-06T04:30:00Z',
        scheduledEnd: '2020-01-06T05:30:00Z',
        customer: { id: 'c1', displayName: 'Asha Rao', phone: '+91 90000 11111' },
      })
    )
    renderApp(`/pro/bookings/${ID}`)

    const done = await screen.findByRole('button', { name: 'Mark completed' })
    const call = screen.getByRole('link', { name: /^Call Asha/ })
    expect(done.compareDocumentPosition(call)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(
      call.compareDocumentPosition(screen.getByRole('button', { name: 'Cancel booking' }))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('shows no call button when the customer gave no number', async () => {
    pro()
    store(booking({ status: 'CONFIRMED', actions: ['CANCEL'] }))
    renderApp(`/pro/bookings/${ID}`)

    await screen.findByRole('heading', { name: 'You’re booked with Asha' })
    expect(screen.queryByRole('link', { name: /^Call/ })).not.toBeInTheDocument()
  })

  it('puts the review form in the last step, then the review there once posted', async () => {
    customer()
    const state = store(moved('COMPLETED', { canReview: true }))
    server.use(
      http.post('*/api/v1/bookings/:id/review', () => {
        const review = { id: 'r1', rating: 5, createdAt: '2026-12-22T10:00:00Z', hidden: false }
        state.current = moved('COMPLETED', { review })
        return HttpResponse.json(review, { status: 201 })
      })
    )
    const { user } = renderApp(`/bookings/${ID}`)

    const progress = await screen.findByRole('list', { name: 'Progress' })
    const last = () => within(progress).getAllByRole('listitem').at(-1) as HTMLElement
    const form = within(last()).getByRole('region', { name: 'How did Ravi do?' })
    await user.click(within(form).getByRole('radio', { name: /^5 stars/ }))
    await user.click(within(form).getByRole('button', { name: 'Post review' }))

    expect(await screen.findByRole('heading', { name: 'All done' })).toBeInTheDocument()
    const review = within(last()).getByRole('region', { name: 'Your review' })
    expect(within(review).getByText('Rated 5 out of 5')).toBeInTheDocument()
    await waitFor(() =>
      expect(within(review).getByRole('heading', { name: 'Your review' })).toHaveFocus()
    )
  })
})

describe('the bookings pages', () => {
  it('keeps everything open in one list, in the server’s order, each row saying its status', async () => {
    customer()
    const job = (id: string, title: string, overrides: Partial<Booking> = {}) =>
      booking({
        id: `40000000-0000-4000-8000-00000000000${id}`,
        service: { ...booking().service, title },
        actions: ['CANCEL'],
        ...overrides,
      })
    const groups: string[] = []
    server.use(
      http.get('*/api/v1/bookings', ({ request }) => {
        const group = new URL(request.url).searchParams.get('group') ?? ''
        groups.push(group)
        return HttpResponse.json(
          page([
            job('1', 'Deep clean', { status: 'CONFIRMED' }),
            job('2', 'Fan installation'),
            job('3', 'Tap repair', { status: 'CONFIRMED' }),
          ])
        )
      })
    )
    renderApp('/bookings')

    const list = await screen.findByRole('region', { name: 'Upcoming bookings' })
    const rows = within(list).getAllByRole('article')
    expect(rows.map((row) => within(row).getByRole('heading').textContent)).toEqual([
      'Deep clean',
      'Fan installation',
      'Tap repair',
    ])
    expect(within(rows[0] as HTMLElement).getByText('Confirmed')).toBeInTheDocument()
    expect(within(rows[1] as HTMLElement).getByText('Waiting for Ravi')).toBeInTheDocument()
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
    expect(within(rows[0] as HTMLElement).getByRole('link')).toHaveAttribute(
      'href',
      '/bookings/40000000-0000-4000-8000-000000000001'
    )
    expect(new Set(groups)).toEqual(new Set(['OPEN']))
    expect(document.body).not.toHaveTextContent(ID.slice(0, 8))
  })

  it('keeps the past behind a tab that stays in the address, with its status and more pages', async () => {
    customer()
    const older = moved('CANCELLED', {
      id: '40000000-0000-4000-8000-000000000002',
      service: { ...booking().service, title: 'Unblock a drain' },
    })
    server.use(
      http.get('*/api/v1/bookings', ({ request }) => {
        const query = new URL(request.url).searchParams
        if (query.get('group') !== 'PAST') return HttpResponse.json(page([]))
        const number = Number(query.get('page'))
        return HttpResponse.json(
          page([number === 0 ? moved('EXPIRED') : older], {
            page: number,
            totalItems: 2,
            totalPages: 2,
          })
        )
      })
    )
    const { user, router } = renderApp('/bookings')

    expect(await screen.findByText('Nothing coming up.')).toBeInTheDocument()
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Find a pro' })
    ).toHaveAttribute('href', '/pros')
    await user.click(screen.getByRole('link', { name: 'Past' }))

    expect(router.state.location.search).toBe('?tab=past')
    expect(screen.getByRole('link', { name: 'Past' })).toHaveAttribute('aria-current', 'page')
    const past = await screen.findByRole('region', { name: 'Past bookings' })
    expect(await within(past).findByText('Not answered')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show more past bookings' }))
    expect(await within(past).findByText('Cancelled by you')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Upcoming' }))
    expect(router.state.location.search).toBe('')
  })

  it('gives the pro the same rows with their buttons, and focus stays in the list', async () => {
    pro()
    const state = store(booking())
    answer(state, 'decline', () => moved('DECLINED'))
    const { user } = renderApp('/pro/bookings')

    const list = await screen.findByRole('region', { name: 'Upcoming bookings' })
    expect(within(list).getByRole('article', { name: 'Fix a leaking tap' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Past' })).toBeInTheDocument()

    await user.click(within(list).getByRole('button', { name: 'Decline' }))
    await user.click(screen.getByRole('button', { name: 'Decline request' }))

    expect(await screen.findByText('No requests or jobs right now.')).toBeInTheDocument()
    await waitFor(() => expect(list).toHaveFocus())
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

  it('notices the job starting and ending while the page is left open', async () => {
    vi.setSystemTime(new Date('2099-01-05T04:29:45Z'))
    customer()
    // The server sends the same thing every time; only the clock moves.
    store(booking({ status: 'CONFIRMED', actions: [] }))
    renderApp(`/bookings/${ID}`)
    expect(await screen.findByRole('heading', { name: 'Ravi is booked' })).toBeInTheDocument()

    await nextRefresh()
    expect(
      await screen.findByRole('heading', { name: 'It’s time for Ravi’s visit' })
    ).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(60 * 60_000))
    expect(
      await screen.findByRole('heading', { name: 'Ravi hasn’t marked this done yet' })
    ).toBeInTheDocument()
  })

  it('brings in a new request and its count without a reload', async () => {
    pro()
    const state = store(moved('EXPIRED'))
    renderApp('/pro/dashboard')
    expect(await screen.findByText('No requests or jobs right now.')).toBeInTheDocument()

    state.current = booking()
    await nextRefresh()

    expect(await screen.findByRole('article', { name: 'Fix a leaking tap' })).toBeInTheDocument()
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
    expect(
      await screen.findByRole('heading', { name: 'Waiting for Ravi to answer' })
    ).toBeInTheDocument()

    focusManager.setFocused(false)
    state.current = moved('CONFIRMED', { actions: ['CANCEL'] })
    await nextRefresh()
    expect(reads).toBe(1)

    focusManager.setFocused(true)
    await nextRefresh()
    expect(await screen.findByRole('heading', { name: 'Ravi is booked' })).toBeInTheDocument()

    state.current = moved('COMPLETED')
    await nextRefresh()
    expect(await screen.findByRole('heading', { name: 'The job is done' })).toBeInTheDocument()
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
    const { user } = renderApp(`/pro/bookings/${ID}`)
    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }))
    await user.type(screen.getByLabelText('Reason for Asha'), 'Van broke down')

    state.current = moved('CANCELLED')
    await nextRefresh()
    // By its text: the open dialog hides the page's headings from the accessibility tree.
    expect(await screen.findByText('Asha withdrew this request')).toBeInTheDocument()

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

  it('keeps focus on the list’s heading when the last passed job leaves it', async () => {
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

    expect(await screen.findByText('No requests or jobs right now.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Needs you' })).toHaveFocus()
  })

  it('sends a request once however often Accept is pressed', async () => {
    const state = store(booking())
    answer(state, 'accept', () => moved('CONFIRMED', { actions: ['CANCEL'] }))
    const { user } = renderApp('/pro/dashboard')

    await user.dblClick(await screen.findByRole('button', { name: 'Accept' }))

    await screen.findByRole('region', { name: 'Next jobs' })
    expect(state.calls).toHaveLength(1)
  })
})
