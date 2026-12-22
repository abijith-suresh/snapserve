import { focusManager, type QueryClient } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, page, problem, server } from '@/test/server'
import { type Notification, notificationKeys, UNREAD_POLL_MS } from './api'
import { relativeTime } from './format'

const BOOKING = '40000000-0000-4000-8000-000000000001'

function notification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: '50000000-0000-4000-8000-000000000001',
    type: 'BOOKING_REQUESTED',
    bookingId: BOOKING,
    title: 'New request from Asha Rao',
    body: 'Asha Rao asked for “Fix a leaking tap”.',
    read: false,
    createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    ...overrides,
  }
}

/** The API's notifications, held in memory so reading one changes what comes back. */
function inbox(items: Notification[] = []) {
  const state = { items, counts: 0, read: [] as string[] }
  server.use(
    http.get('*/api/v1/notifications/unread-count', () => {
      state.counts++
      return HttpResponse.json({ unread: state.items.filter((n) => !n.read).length })
    }),
    http.get('*/api/v1/notifications', () => HttpResponse.json(page(state.items))),
    http.post('*/api/v1/notifications/read-all', () => {
      state.read.push('all')
      state.items = state.items.map((n) => ({ ...n, read: true }))
      return new HttpResponse(null, { status: 204 })
    }),
    http.post('*/api/v1/notifications/:id/read', ({ params }) => {
      state.read.push(String(params.id))
      state.items = state.items.map((n) => (n.id === params.id ? { ...n, read: true } : n))
      return new HttpResponse(null, { status: 204 })
    })
  )
  return state
}

/** The pro's dashboard, counting how often its booking lists are fetched. */
function bookings() {
  const state = { lists: 0, counts: 0 }
  server.use(
    http.get('*/api/v1/bookings', () => {
      state.lists++
      return HttpResponse.json(page([]))
    }),
    http.get('*/api/v1/bookings/counts', () => {
      state.counts++
      return HttpResponse.json({ requested: 0, upcoming: 0, awaitingCompletion: 0 })
    }),
    http.get('*/api/v1/bookings/:id', () => problem(404, 'There is no such booking'))
  )
  return state
}

const pro = () => startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))

/** Waits until the starting count is in, so that what arrives afterwards is news. */
const firstCount = (queryClient: QueryClient) =>
  waitFor(() =>
    expect(
      queryClient.getQueryCache().findAll({ queryKey: ['notifications'] })[0]?.state.data
    ).toBeDefined()
  )

const askAgain = (queryClient: QueryClient) =>
  act(() => queryClient.refetchQueries({ queryKey: ['notifications'], type: 'active' }))

const bell = (name: string | RegExp = /^Notifications/) => screen.findByRole('button', { name })

/** jsdom matches no media query, which is a phone; this makes the screen a desktop's. */
function desktop() {
  const phone = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...phone(query),
    matches: query === '(min-width: 768px)',
  }))
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  focusManager.setFocused(undefined)
})

describe('the notification bell', () => {
  it('shows the unread count, capped on the badge and exact in its name', async () => {
    inbox(Array.from({ length: 12 }, (_, i) => notification({ id: `n${i}` })))
    bookings()
    pro()
    renderApp('/pro/dashboard')

    const button = await bell('Notifications, 12 unread')
    expect(within(button).getByText('9+')).toBeInTheDocument()
  })

  it('is not there for guests or admins', async () => {
    renderApp('/pros')
    await screen.findByRole('link', { name: 'Log in' })
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument()

    act(() => startSession(authResponse({ role: 'ADMIN' })))
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument()
  })

  it('polls the count while the tab is visible and updates without a reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const news = inbox()
    bookings()
    pro()
    const { queryClient } = renderApp('/pro/dashboard')
    await firstCount(queryClient)

    news.items = [notification()]
    await act(() => vi.advanceTimersByTimeAsync(UNREAD_POLL_MS))

    await bell('Notifications, 1 unread')
    expect(await screen.findByText('1 unread notification')).toHaveAttribute('aria-live', 'polite')
  })

  // Booking screens refresh on a timer of their own, so only the count is asked for here.
  it('fetches the bookings again only when the count grows', async () => {
    const news = inbox()
    const lists = bookings()
    pro()
    const { queryClient } = renderApp('/pro/dashboard')
    await firstCount(queryClient)
    await waitFor(() => expect(lists.counts).toBe(1))
    const listsBefore = lists.lists
    const poll = () => askAgain(queryClient)

    await poll()
    expect(news.counts).toBe(2)
    expect(lists.counts).toBe(1)
    expect(screen.queryByText(/unread notification/)).not.toBeInTheDocument()

    news.items = [notification()]
    await poll()

    await waitFor(() => expect(lists.counts).toBe(2))
    expect(lists.lists).toBeGreaterThan(listsBefore)
  })

  it('announces again when the count falls and climbs back to the same number', async () => {
    const news = inbox()
    bookings()
    pro()
    const { queryClient } = renderApp('/pro/dashboard')
    await firstCount(queryClient)
    const two = [notification(), notification({ id: 'n2' })]

    news.items = two
    await askAgain(queryClient)
    const region = await screen.findByText('2 unread notifications')

    news.items = [notification()]
    await askAgain(queryClient)
    await waitFor(() => expect(region).toBeEmptyDOMElement())

    news.items = two
    await askAgain(queryClient)
    await waitFor(() => expect(region).toHaveTextContent('2 unread notifications'))
  })

  it('asks for the count again when the panel opens, so the badge matches the list', async () => {
    desktop()
    const news = inbox()
    bookings()
    pro()
    const { user, queryClient } = renderApp('/pro/dashboard')
    await firstCount(queryClient)

    // Arrives between polls.
    news.items = [notification()]
    await user.click(await bell('Notifications'))

    await bell('Notifications, 1 unread')
    const panel = screen.getByRole('dialog', { name: 'Notifications' })
    expect(within(panel).getByRole('button', { name: 'Mark all read' })).toBeInTheDocument()
  })

  it('stops polling in a hidden tab and asks again on focus', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const news = inbox()
    bookings()
    pro()
    renderApp('/pro/dashboard')
    await waitFor(() => expect(news.counts).toBe(1))

    act(() => focusManager.setFocused(false))
    await act(() => vi.advanceTimersByTimeAsync(UNREAD_POLL_MS * 3))
    expect(news.counts).toBe(1)

    news.items = [notification()]
    act(() => focusManager.setFocused(true))
    await bell('Notifications, 1 unread')
  })

  it('forgets the last account’s notifications on logout', async () => {
    inbox([notification()])
    bookings()
    pro()
    const { user, queryClient } = renderApp('/pro/dashboard')
    await user.click(await bell('Notifications, 1 unread'))
    await screen.findByRole('link', { name: /New request from Asha Rao/ })
    const cached = () =>
      queryClient.getQueryCache().findAll({ queryKey: notificationKeys.everyone })
    expect(cached()).not.toHaveLength(0)

    act(() => endSession({ loggedOut: true }))

    await waitFor(() => expect(cached()).toHaveLength(0))
  })
})

describe('the notification panel', () => {
  it('lists news with its age and marks what is unread', async () => {
    inbox([notification(), notification({ id: 'n2', title: 'Old news', read: true })])
    bookings()
    pro()
    const { user } = renderApp('/pro/dashboard')
    await user.click(await bell('Notifications, 1 unread'))

    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    const unread = await within(panel).findByRole('link', { name: /New request/ })
    expect(unread).toHaveAccessibleName(/^Unread\./)
    expect(unread).toHaveAttribute('href', `/pro/bookings/${BOOKING}`)
    expect(within(unread).getByText('5 minutes ago')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: /Old news/ })).not.toHaveAccessibleName(/Unread/)
  })

  it('opening one marks it read and goes to the booking', async () => {
    const news = inbox([notification()])
    bookings()
    startSession(authResponse())
    const { user, router } = renderApp('/bookings')
    await user.click(await bell('Notifications, 1 unread'))

    await user.click(await screen.findByRole('link', { name: /New request/ }))

    expect(router.state.location.pathname).toBe(`/bookings/${BOOKING}`)
    await waitFor(() => expect(news.read).toEqual([news.items[0]?.id]))
    await bell('Notifications')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each(['phone', 'desktop'])('marks everything read on a %s', async (screenSize) => {
    if (screenSize === 'desktop') desktop()
    const news = inbox([notification(), notification({ id: 'n2' })])
    bookings()
    pro()
    const { user } = renderApp('/pro/dashboard')
    await user.click(await bell('Notifications, 2 unread'))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    // Focus starts on the panel, so a stray Enter can't mark everything read.
    expect(panel).toHaveFocus()

    await user.click(within(panel).getByRole('button', { name: 'Mark all read' }))

    await waitFor(() => expect(news.read).toEqual(['all']))
    expect(within(panel).queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument()
    // The pressed button is gone; focus stays in the panel, on its heading.
    expect(within(panel).getByRole('heading', { name: 'Notifications' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await bell()).toHaveFocus()
  })

  it('says when there is nothing yet', async () => {
    bookings()
    pro()
    const { user } = renderApp('/pro/dashboard')
    await user.click(await bell('Notifications'))

    expect(await screen.findByText('Nothing yet')).toBeInTheDocument()
  })

  it('offers to try again when the list can’t be loaded', async () => {
    const news = inbox([notification()])
    bookings()
    server.use(http.get('*/api/v1/notifications', () => problem(500, 'Broken'), { once: true }))
    pro()
    const { user } = renderApp('/pro/dashboard')
    await user.click(await bell('Notifications, 1 unread'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load your notifications')
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('link', { name: /New request/ })).toBeInTheDocument()
    expect(news.read).toEqual([])
  })

  it('loads older ones on request', async () => {
    bookings()
    server.use(
      http.get('*/api/v1/notifications', ({ request }) => {
        const second = new URL(request.url).searchParams.get('page') === '1'
        const item = second
          ? notification({ id: 'n2', title: 'Older news' })
          : notification({ title: 'Newer news' })
        return HttpResponse.json(
          page([item], { page: second ? 1 : 0, size: 1, totalItems: 2, totalPages: 2 })
        )
      })
    )
    pro()
    const { user } = renderApp('/pro/dashboard')
    await user.click(await bell('Notifications'))

    await user.click(await screen.findByRole('button', { name: 'Show older' }))

    expect(await screen.findByRole('link', { name: /Older news/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Newer news/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show older' })).not.toBeInTheDocument()
  })
})

describe('relativeTime', () => {
  const now = new Date('2026-12-22T12:00:00Z')

  it.each([
    ['2026-12-22T11:59:30Z', 'just now'],
    ['2026-12-22T12:00:20Z', 'just now'],
    ['2026-12-22T11:59:00Z', '1 minute ago'],
    ['2026-12-22T09:00:00Z', '3 hours ago'],
    ['2026-12-21T12:00:00Z', 'yesterday'],
    ['2026-12-18T12:00:00Z', '4 days ago'],
    ['2026-12-12T12:00:00Z', '12 Dec'],
    ['2025-12-12T12:00:00Z', '12 Dec 2025'],
  ])('reads %s as %s', (instant, label) => {
    expect(relativeTime(instant, now)).toBe(label)
  })
})
