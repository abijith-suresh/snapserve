import { onlineManager } from '@tanstack/react-query'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NETWORK_ERROR } from '@/features/auth/server-errors'
import { localDate, longDate } from '@/features/discovery/format'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import {
  authResponse,
  HttpResponse,
  http,
  page,
  problem,
  publicProvider,
  server,
} from '@/test/server'
import type { Booking, CreateBookingRequest, RevisedQuote } from './api'
import { parseBookState } from './book-state'

const PRO_ID = '7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002'
const TAP = '30000000-0000-4000-8000-000000000001'
const CLEAN = '30000000-0000-4000-8000-000000000002'
const BOOK = `/pros/${PRO_ID}/book`
const ZONE = 'Asia/Kolkata'
const BOOKING_ID = '40000000-0000-4000-8000-000000000001'

const tomorrow = localDate(new Date(Date.now() + 86_400_000), ZONE)
/** 9:00 and 9:30 am India time, tomorrow. */
const NINE = `${tomorrow}T03:30:00Z`
const NINE_THIRTY = `${tomorrow}T04:00:00Z`

function customer() {
  startSession(authResponse())
}

/**
 * Stubs the pro and their slots; `taken` starts drop out of later slot lists, and lengths in
 * `onlyLater` only fit the later start.
 */
function stubPro(options: { taken?: string[]; onlyLater?: number[] } = {}) {
  const slotCalls: number[] = []
  server.use(
    http.get('*/api/v1/providers/:id', () => HttpResponse.json(publicProvider())),
    http.get('*/api/v1/providers/:id/slots', ({ request }) => {
      const minutes = Number(new URL(request.url).searchParams.get('durationMinutes'))
      slotCalls.push(minutes)
      const starts = [NINE, NINE_THIRTY].filter(
        (start) =>
          (slotCalls.length === 1 || !options.taken?.includes(start)) &&
          !(options.onlyLater?.includes(minutes) && start === NINE)
      )
      return HttpResponse.json({
        timeZone: ZONE,
        durationMinutes: minutes,
        bookable: true,
        days: [{ date: tomorrow, starts }],
      })
    }),
    http.get('*/api/v1/me/address', () =>
      HttpResponse.json({ line1: '12 Marine Drive', city: 'Kochi', postalCode: '682001' })
    )
  )
  return slotCalls
}

/** Answers the first request with the pro's new terms, then books whatever is sent. */
function reviseOnce(revisedQuote: RevisedQuote) {
  const sent: CreateBookingRequest[] = []
  server.use(
    http.post('*/api/v1/bookings', async ({ request }) => {
      const body = (await request.json()) as CreateBookingRequest
      sent.push(body)
      if (sent.length === 1) {
        return HttpResponse.json(
          {
            title: 'Conflict',
            status: 409,
            detail: 'The pro changed this service since you opened the page.',
            instance: '/api/v1/bookings',
            revisedQuote,
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } }
        )
      }
      return HttpResponse.json(booking(body), { status: 201 })
    })
  )
  return sent
}

const ADDRESS = {
  addressLine1: '12 Marine Drive',
  citySlug: 'kochi',
  postalCode: '682001',
}

function booking(body: CreateBookingRequest): Booking {
  const minutes = body.durationMinutes ?? 60
  return {
    id: BOOKING_ID,
    status: 'REQUESTED',
    scheduledStart: body.start,
    scheduledEnd: new Date(Date.parse(body.start) + minutes * 60_000).toISOString(),
    durationMinutes: minutes,
    timeZone: ZONE,
    service: {
      offeringId: body.offeringId,
      title: 'Fix a leaking tap',
      category: { slug: 'plumbing', name: 'Plumbing' },
      pricingType: 'FIXED',
      unitPrice: 499,
      currency: 'INR',
    },
    price: { amount: 499, currency: 'INR', estimate: false },
    address: {
      line1: body.addressLine1,
      line2: body.addressLine2,
      city: body.citySlug === 'kochi' ? 'Kochi' : body.citySlug,
      postalCode: body.postalCode,
    },
    note: body.note,
    pro: { id: PRO_ID, displayName: 'Ravi Kumar' },
    customer: { id: 'c1', displayName: 'Asha Rao' },
    createdAt: new Date().toISOString(),
    timeline: [{ status: 'REQUESTED', at: new Date().toISOString() }],
    actions: ['CANCEL'],
    canReview: false,
    canReply: false,
  }
}

// The review ignores a press for a moment after it appears. Time stands still until a test says it
// has passed, so how fast the machine is never decides whether a press counts.
let clock = 0
const settle = () => {
  clock += 1000
}
beforeEach(() => {
  clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  // What was typed is kept in the tab; each test starts with a fresh one.
  sessionStorage.clear()
})

/** A link with everything the first step asks. */
const chosen = (service = TAP, extra = '') =>
  `${BOOK}?service=${service}${extra}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
const HOURLY = chosen(CLEAN, '&duration=150')

/** Picks a day on the calendar, turning to its month first if tomorrow's isn't it. */
async function pickDay(user: UserEvent, date: string) {
  if (date.slice(0, 7) !== tomorrow.slice(0, 7)) {
    await user.click(screen.getByRole('button', { name: 'Next month' }))
  }
  await user.click(
    screen.getByRole('button', { name: new RegExp(`^${longDate(date, 'numeric')}, `) })
  )
}

const stepHeading = (step: 1 | 2 | 3) =>
  screen.findByRole('heading', { level: 2, name: new RegExp(`^Step ${step} of 3`) })

const button = (name: string | RegExp) => screen.getByRole('button', { name })

/** Renders the review of a fully chosen booking; the saved address fills the second step. */
async function review(path = chosen()) {
  const app = renderApp(`${path}&step=3`)
  await screen.findByRole('button', { name: 'Send request' })
  settle()
  return app
}

const query = (router: { state: { location: { search: string } } }) =>
  new URLSearchParams(router.state.location.search)

describe('booking a pro', () => {
  it('goes from service and time to the address to one review, then sends it', async () => {
    customer()
    stubPro()
    let sent: CreateBookingRequest | undefined
    server.use(
      http.post('*/api/v1/bookings', async ({ request }) => {
        sent = (await request.json()) as CreateBookingRequest
        return HttpResponse.json(booking(sent), { status: 201 })
      })
    )
    const { user, router } = renderApp(BOOK)

    expect(await stepHeading(1)).toHaveTextContent('Service and time')
    await user.click(await screen.findByRole('radio', { name: /Fix a leaking tap/ }))
    await user.click(await screen.findByRole('radio', { name: '9:30 am' }))
    await user.click(button('Continue'))

    // The new step takes focus, so it is announced.
    const second = await stepHeading(2)
    expect(second).toHaveTextContent('Address')
    await waitFor(() => expect(second).toHaveFocus())
    expect(await screen.findByText('12 Marine Drive')).toBeInTheDocument()
    expect(screen.queryByLabelText('House or flat, and street')).toBeNull()
    await user.type(screen.getByLabelText('Note (optional)'), 'Under the kitchen sink')
    await user.click(button('Continue'))

    await waitFor(async () => expect(await stepHeading(3)).toHaveFocus())
    expect(screen.getAllByText('Fix a leaking tap')).toHaveLength(1)
    expect(screen.getAllByText('₹499')).toHaveLength(1)
    expect(screen.getByText('9:30 am – 10:30 am')).toBeInTheDocument()
    expect(screen.getByText('Under the kitchen sink')).toBeInTheDocument()
    expect(screen.queryByText('estimate')).toBeNull()
    // The address and note are personal: never in the URL.
    expect(router.state.location.search).not.toMatch(/Marine|kitchen|682001/)
    settle()
    await user.click(button('Send request'))

    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent).toMatchObject({
      providerId: PRO_ID,
      offeringId: TAP,
      start: NINE_THIRTY,
      ...ADDRESS,
      note: 'Under the kitchen sink',
      saveAddress: true,
      expectedTerms: {
        title: 'Fix a leaking tap',
        pricingType: 'FIXED',
        currency: 'INR',
        price: 499,
        durationMinutes: 60,
      },
      expectedPrice: 499,
    })
    expect(sent?.durationMinutes).toBeUndefined()
    expect(await screen.findByText('Request sent to Ravi')).toBeInTheDocument()
    expect(sessionStorage.length).toBe(0)
    // The banner is for this visit: a reload or Back won't announce the request again.
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(screen.getByText('Request sent to Ravi')).toBeInTheDocument()
  })

  it('prices hourly work by the chosen length, and says once that it is an estimate', async () => {
    customer()
    stubPro()
    const { user } = renderApp(`${BOOK}?service=${CLEAN}`)

    const length = await screen.findByRole('combobox', { name: 'Length' })
    expect(within(length).getAllByRole('option')[0]).toHaveTextContent('2 hours')
    await user.selectOptions(length, '150')
    expect(screen.getByText('₹875')).toBeInTheDocument()

    await user.click(await screen.findByRole('radio', { name: '9:00 am' }))
    await user.click(button('Continue'))
    await screen.findByText('12 Marine Drive')
    await user.click(button('Continue'))

    await stepHeading(3)
    expect(screen.getByText('9:00 am – 11:30 am')).toBeInTheDocument()
    expect(screen.getByText('₹875')).toBeInTheDocument()
    expect(screen.getAllByText(/estimate/i)).toHaveLength(1)
  })

  it('opens at the address when a time was picked on the pro’s page', async () => {
    customer()
    stubPro()
    const { user, router } = renderApp(`/pros/${PRO_ID}`)

    await user.click(await screen.findByRole('link', { name: /^Book 9:00 am/ }))

    await stepHeading(2)
    expect(router.state.location.pathname).toBe(BOOK)
    expect(query(router).get('service')).toBe(TAP)
    expect(query(router).get('start')).toBe(NINE)
    expect(query(router).get('step')).toBe('2')
  })

  it('doesn’t open a step before the ones ahead of it are complete', async () => {
    customer()
    stubPro()
    const { router } = renderApp(`${BOOK}?service=${TAP}&step=3`)

    await stepHeading(1)
    await waitFor(() => expect(query(router).get('step')).toBe('1'))
    cleanup()

    server.use(http.get('*/api/v1/me/address', () => HttpResponse.json({})))
    const second = renderApp(`${chosen()}&step=3`)
    await stepHeading(2)
    await waitFor(() => expect(query(second.router).get('step')).toBe('2'))
  })

  it('goes back one step at a time, keeping what was chosen', async () => {
    customer()
    stubPro()
    const { user, router } = renderApp(`${BOOK}?service=${TAP}`)

    await user.click(await screen.findByRole('radio', { name: '9:00 am' }))
    await user.click(button('Continue'))
    await screen.findByText('12 Marine Drive')
    await user.type(screen.getByLabelText('Note (optional)'), 'Side gate')
    await user.click(button('Continue'))
    await stepHeading(3)

    await act(() => router.navigate(-1))
    await stepHeading(2)
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Side gate')
    await act(() => router.navigate(-1))
    await stepHeading(1)
    expect(screen.getByRole('radio', { name: '9:00 am' })).toBeChecked()
  })

  it('returns to the review after an edit, and Back still goes one step', async () => {
    customer()
    stubPro()
    const { user, router } = renderApp(`${BOOK}?service=${TAP}`)
    await user.click(await screen.findByRole('radio', { name: '9:00 am' }))
    await user.click(button('Continue'))
    await screen.findByText('12 Marine Drive')
    await user.click(button('Continue'))
    await stepHeading(3)

    await user.click(button('Edit time'))
    await stepHeading(1)
    await user.click(await screen.findByRole('radio', { name: '9:30 am' }))
    await user.click(button('Continue'))

    await stepHeading(3)
    expect(screen.getByText('9:30 am – 10:30 am')).toBeInTheDocument()
    expect(query(router).get('start')).toBe(NINE_THIRTY)

    await user.click(button('Edit note'))
    await user.type(await screen.findByLabelText('Note (optional)'), 'Ring twice')
    await user.click(button('Continue'))
    await stepHeading(3)
    expect(screen.getByText('Ring twice')).toBeInTheDocument()

    // The step behind the review is still the address, with the new time kept.
    await act(() => router.navigate(-1))
    await stepHeading(2)
    expect(query(router).get('start')).toBe(NINE_THIRTY)
  })

  it('keeps the choices, address and note through a reload', async () => {
    customer()
    stubPro()
    const { user, router } = renderApp(`${chosen()}&step=2`)
    await user.click(await screen.findByRole('button', { name: 'Use another address' }))
    await user.type(screen.getByLabelText('House or flat, and street'), '4 Beach Road')
    await user.type(screen.getByLabelText('PIN code'), '682002')
    await user.type(screen.getByLabelText('Note (optional)'), 'Blue door')
    await user.click(button('Continue'))
    await stepHeading(3)
    const url = router.state.location.pathname + router.state.location.search
    cleanup()

    renderApp(url)
    await stepHeading(3)
    expect(screen.getByText('4 Beach Road')).toBeInTheDocument()
    expect(screen.getByText('Blue door')).toBeInTheDocument()
  })

  it('comes back to the same step after the session runs out', async () => {
    customer()
    stubPro()
    const { user, router } = await review()
    await user.click(button('Edit note'))
    await user.type(await screen.findByLabelText('Note (optional)'), 'Blue door')
    await user.click(button('Continue'))
    await stepHeading(3)

    act(() => endSession())
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(screen.getByText('Your session ended. Log in again to continue.')).toBeInTheDocument()

    act(() => customer())
    await stepHeading(3)
    expect(screen.getByText('Blue door')).toBeInTheDocument()
  })

  it('doesn’t send from the second tap of a double tap on Continue', async () => {
    customer()
    stubPro()
    let attempts = 0
    server.use(
      http.post('*/api/v1/bookings', () => {
        attempts += 1
        return HttpResponse.error()
      })
    )
    const { user } = renderApp(`${chosen()}&step=2`)
    await screen.findByText('12 Marine Drive')
    await user.click(button('Continue'))
    await stepHeading(3)

    // The same place now says "Send request", and doesn't look any different for ignoring this.
    expect(button('Send request')).toBeEnabled()
    await user.click(button('Send request'))
    expect(screen.queryByRole('button', { name: 'Sending your request…' })).toBeNull()
    expect(attempts).toBe(0)

    settle()
    await user.click(button('Send request'))
    await waitFor(() => expect(attempts).toBe(1))
  })

  it('doesn’t agree to new terms from the second tap of a double tap on Send', async () => {
    customer()
    stubPro()
    const sent = reviseOnce({
      title: 'Fix a leaking tap',
      pricingType: 'FIXED',
      unitPrice: 800,
      currency: 'INR',
      durationMinutes: 60,
      minimumDurationMinutes: null,
      bookedMinutes: 60,
      agreedPrice: 800,
      estimate: false,
    })
    const { user, router } = await review()
    await user.click(button('Send request'))
    await user.click(await screen.findByRole('button', { name: 'Agree and send' }))
    expect(screen.queryByRole('button', { name: 'Sending your request…' })).toBeNull()
    expect(sent).toHaveLength(1)

    settle()
    await user.click(button('Agree and send'))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent).toHaveLength(2)
  })

  it('asks to agree when the price changes under someone reading the review', async () => {
    customer()
    stubPro()
    let sent: CreateBookingRequest | undefined
    server.use(
      http.post('*/api/v1/bookings', async ({ request }) => {
        sent = (await request.json()) as CreateBookingRequest
        return HttpResponse.json(booking(sent), { status: 201 })
      })
    )
    const { user, queryClient } = await review()

    const { offerings } = publicProvider()
    server.use(
      http.get('*/api/v1/providers/:id', () =>
        HttpResponse.json(
          publicProvider({
            offerings: offerings.map((o) => (o.id === TAP ? { ...o, price: 800 } : o)),
          })
        )
      )
    )
    await act(() => queryClient.invalidateQueries())

    expect(await screen.findByRole('alert')).toHaveTextContent('This service’s price changed.')
    expect(screen.getByText('₹499')).toHaveTextContent('was ₹499')
    // Nor may a press that was already on its way agree to it.
    await user.click(button('Agree and send'))
    expect(sent).toBeUndefined()

    settle()
    await user.click(button('Agree and send'))
    await waitFor(() => expect(sent).toBeDefined())
    expect(sent).toMatchObject({ expectedTerms: { price: 800 }, expectedPrice: 800 })
  })

  it('keeps the URL following the choices after going back a step', async () => {
    customer()
    stubPro()
    const { user, router } = renderApp(`${BOOK}?service=${TAP}`)
    await user.click(await screen.findByRole('radio', { name: '9:00 am' }))
    await user.click(button('Continue'))
    await stepHeading(2)

    await act(() => router.navigate(-1))
    await stepHeading(1)
    await user.click(screen.getByRole('radio', { name: '9:30 am' }))

    // The URL is what a reload starts from.
    await waitFor(() => expect(query(router).get('start')).toBe(NINE_THIRTY))
  })

  it('keeps a city chosen before the street through a reload', async () => {
    customer()
    stubPro()
    const cities = [
      ...publicProvider().cities,
      { id: 'c-thrissur', slug: 'thrissur', name: 'Thrissur' },
    ]
    server.use(
      http.get('*/api/v1/providers/:id', () => HttpResponse.json(publicProvider({ cities }))),
      http.get('*/api/v1/me/address', () => HttpResponse.json({}))
    )
    const { user } = renderApp(`${chosen()}&step=2`)
    await user.selectOptions(await screen.findByRole('combobox', { name: 'City' }), 'thrissur')
    cleanup()

    renderApp(`${chosen()}&step=2`)
    expect(await screen.findByRole('combobox', { name: 'City' })).toHaveValue('thrissur')
  })

  it('forgets every booking draft on logout', async () => {
    customer()
    stubPro()
    server.use(http.post('*/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 })))
    sessionStorage.setItem('snapserve:booking:someone:another-pro', '{"note":"Gate 4"}')
    const { user, router } = renderApp(`${chosen()}&step=2`)
    await user.type(await screen.findByLabelText('Note (optional)'), 'Blue door')
    expect(sessionStorage.length).toBe(2)

    await user.click(button(/Account menu/))
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(sessionStorage.length).toBe(0)
  })

  it('sends guests to log in and brings them back to their choices', async () => {
    endSession()
    stubPro()
    const { router } = renderApp(`${chosen()}&step=2`)

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    const returnTo = query(router).get('returnTo')
    const back = new URL(returnTo ?? '', 'http://localhost')
    expect(back.pathname).toBe(BOOK)
    expect(back.searchParams.get('step')).toBe('2')
    expect(parseBookState(back.searchParams)).toEqual({
      service: TAP,
      duration: null,
      date: tomorrow,
      start: NINE,
    })
  })

  it('shows a price the pro raised meanwhile and books it once agreed', async () => {
    customer()
    stubPro()
    const sent = reviseOnce({
      title: 'Fix a leaking tap',
      pricingType: 'FIXED',
      unitPrice: 800,
      currency: 'INR',
      durationMinutes: 60,
      minimumDurationMinutes: null,
      bookedMinutes: 60,
      agreedPrice: 800,
      estimate: false,
    })
    const { user, router } = await review()
    settle()
    await user.click(button('Send request'))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('This service’s price changed.')
    await waitFor(() => expect(alert).toHaveFocus())
    expect(screen.getByText('₹800')).toBeInTheDocument()
    expect(screen.getByText('₹499')).toHaveTextContent('was ₹499')
    expect(query(router).get('step')).toBe('3')

    settle()
    await user.click(button('Agree and send'))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent).toHaveLength(2)
    expect(sent[0]).toMatchObject({ expectedPrice: 499 })
    expect(sent[1]).toMatchObject({
      start: NINE,
      ...ADDRESS,
      expectedTerms: { pricingType: 'FIXED', price: 800, durationMinutes: 60 },
      expectedPrice: 800,
    })
  })

  it('moves an hourly booking up to a raised minimum and prices it again', async () => {
    customer()
    stubPro()
    const sent = reviseOnce({
      title: 'Deep clean a kitchen',
      pricingType: 'HOURLY',
      unitPrice: 350,
      currency: 'INR',
      durationMinutes: null,
      minimumDurationMinutes: 240,
      bookedMinutes: 240,
      agreedPrice: 1400,
      estimate: true,
    })
    const { user, router } = await review(HOURLY)
    settle()
    await user.click(button('Send request'))

    expect(await screen.findByRole('alert')).toHaveTextContent('price and length changed')
    expect(screen.getByText('Now 4 hours, was 2 hr 30 min.')).toBeInTheDocument()
    expect(screen.getByText('The shortest booking is now 4 hours.')).toBeInTheDocument()
    expect(screen.getByText('₹1,400')).toBeInTheDocument()
    expect(query(router).get('duration')).toBe('240')

    await waitFor(() => expect(button('Agree and send')).toBeEnabled())
    settle()
    await user.click(button('Agree and send'))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent[1]).toMatchObject({
      start: NINE,
      durationMinutes: 240,
      expectedTerms: { pricingType: 'HOURLY', price: 350, minimumDurationMinutes: 240 },
      expectedPrice: 1400,
    })
  })

  it('asks for another time when a longer fixed length no longer fits the chosen one', async () => {
    customer()
    stubPro({ onlyLater: [90] })
    const sent = reviseOnce({
      title: 'Fix a leaking tap',
      pricingType: 'FIXED',
      unitPrice: 499,
      currency: 'INR',
      durationMinutes: 90,
      minimumDurationMinutes: null,
      bookedMinutes: 90,
      agreedPrice: 499,
      estimate: false,
    })
    const { user } = await review()
    settle()
    await user.click(button('Send request'))

    await stepHeading(1)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This service changed and your time no longer fits.'
    )
    await user.click(button('Continue'))
    expect(screen.getByText('Choose a start time')).toBeInTheDocument()
    expect(sent).toHaveLength(1)

    await user.click(screen.getByRole('radio', { name: '9:30 am' }))
    await user.click(button('Continue'))

    // Straight back to the review, which still says what changed.
    await stepHeading(3)
    expect(screen.getByText('Now 1 hr 30 min, was 1 hour.')).toBeInTheDocument()
    settle()
    await user.click(button('Agree and send'))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]).toMatchObject({
      start: NINE_THIRTY,
      expectedTerms: { pricingType: 'FIXED', price: 499, durationMinutes: 90 },
      expectedPrice: 499,
    })
  })

  it('drops the changed terms, and their price, once the length is changed', async () => {
    customer()
    stubPro()
    reviseOnce({
      title: 'Deep clean a kitchen',
      pricingType: 'HOURLY',
      unitPrice: 400,
      currency: 'INR',
      durationMinutes: null,
      minimumDurationMinutes: 120,
      bookedMinutes: 150,
      agreedPrice: 1000,
      estimate: true,
    })
    const { user } = await review(HOURLY)
    settle()
    await user.click(button('Send request'))
    await screen.findByRole('button', { name: 'Agree and send' })
    expect(screen.getByText('Now ₹400 an hour, was ₹350 an hour.')).toBeInTheDocument()

    await user.click(button('Edit service'))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Length' }), '180')
    await user.click(await screen.findByRole('radio', { name: '9:00 am' }))
    await user.click(button('Continue'))

    await stepHeading(3)
    expect(screen.getByText('₹1,200')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agree and send' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('agrees with the server’s own figure, again after a request that fails', async () => {
    customer()
    stubPro()
    // A paisa under what the page works out for 150 minutes at this rate (₹833.33).
    const revisedQuote: RevisedQuote = {
      title: 'Deep clean a kitchen',
      pricingType: 'HOURLY',
      unitPrice: 333.33,
      currency: 'INR',
      durationMinutes: null,
      minimumDurationMinutes: 120,
      bookedMinutes: 150,
      agreedPrice: 833.32,
      estimate: true,
    }
    const sent: CreateBookingRequest[] = []
    server.use(
      http.post('*/api/v1/bookings', async ({ request }) => {
        const body = (await request.json()) as CreateBookingRequest
        sent.push(body)
        if (sent.length === 1) {
          return HttpResponse.json(
            { title: 'Conflict', status: 409, detail: 'Changed.', revisedQuote },
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } }
          )
        }
        if (sent.length === 2) return HttpResponse.error()
        if (sent.length === 3) return problem(503, 'Busy')
        return HttpResponse.json(booking(body), { status: 201 })
      })
    )
    const { user, router } = await review(HOURLY)
    settle()
    await user.click(button('Send request'))

    const agree = { name: 'Agree and send' }
    settle()
    await user.click(await screen.findByRole('button', agree))
    expect(await screen.findByText(NETWORK_ERROR)).toBeInTheDocument()
    settle()
    await user.click(screen.getByRole('button', agree))
    expect(await screen.findByText(/Something went wrong on our side/)).toBeInTheDocument()
    expect(screen.queryByText(NETWORK_ERROR)).toBeNull()
    settle()
    await user.click(screen.getByRole('button', agree))

    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent.map((body) => body.expectedPrice)).toEqual([875, 833.32, 833.32, 833.32])
  })

  it('sends one request however often the button is pressed', async () => {
    customer()
    stubPro()
    let attempts = 0
    let answer: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      answer = resolve
    })
    server.use(
      http.post('*/api/v1/bookings', async ({ request }) => {
        attempts += 1
        await held
        return HttpResponse.json(booking((await request.json()) as CreateBookingRequest), {
          status: 201,
        })
      })
    )
    const { user, router } = await review()
    settle()
    await user.dblClick(button('Send request'))
    await user.click(button('Sending your request…'))
    answer()

    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(attempts).toBe(1)
  })

  it('fails a request at once when offline, and never sends it later', async () => {
    customer()
    stubPro()
    let attempts = 0
    server.use(
      http.post('*/api/v1/bookings', () => {
        attempts += 1
        return HttpResponse.error()
      })
    )
    const { user } = await review()
    onlineManager.setOnline(false)
    try {
      settle()
      await user.click(button('Send request'))

      expect(await screen.findByText(NETWORK_ERROR)).toBeInTheDocument()
      expect(button('Send request')).toBeEnabled()
    } finally {
      await act(async () => onlineManager.setOnline(true))
    }
    expect(attempts).toBe(1)
  })

  it('shows the newest terms when the pro changes them again before the customer agrees', async () => {
    customer()
    stubPro()
    const revisedAt = (price: number) => ({
      title: 'Fix a leaking tap',
      pricingType: 'FIXED' as const,
      unitPrice: price,
      currency: 'INR',
      durationMinutes: 60,
      minimumDurationMinutes: null,
      bookedMinutes: 60,
      agreedPrice: price,
      estimate: false,
    })
    const sent: CreateBookingRequest[] = []
    server.use(
      http.post('*/api/v1/bookings', async ({ request }) => {
        const body = (await request.json()) as CreateBookingRequest
        sent.push(body)
        if (sent.length < 3) {
          return HttpResponse.json(
            {
              title: 'Conflict',
              status: 409,
              detail: 'Changed.',
              revisedQuote: revisedAt(sent.length === 1 ? 800 : 900),
            },
            { status: 409, headers: { 'Content-Type': 'application/problem+json' } }
          )
        }
        return HttpResponse.json(booking(body), { status: 201 })
      })
    )
    const { user, router } = await review()
    settle()
    await user.click(button('Send request'))
    settle()
    await user.click(await screen.findByRole('button', { name: 'Agree and send' }))

    expect(await screen.findByText('₹900')).toBeInTheDocument()
    expect(screen.getByText('₹800')).toHaveTextContent('was ₹800')
    settle()
    await user.click(await screen.findByRole('button', { name: 'Agree and send' }))

    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent.map((body) => body.expectedPrice)).toEqual([499, 800, 900])
  })

  it('never swaps in another service for a chosen one that has gone', async () => {
    customer()
    stubPro()
    const { offerings } = publicProvider()
    server.use(
      http.get('*/api/v1/providers/:id', () =>
        HttpResponse.json(publicProvider({ offerings: offerings.filter((o) => o.id === CLEAN) }))
      )
    )
    renderApp(`${chosen()}&step=3`)

    await stepHeading(1)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That service is no longer offered. Choose another one.'
    )
    expect(screen.getByRole('radio', { name: /kitchen/ })).not.toBeChecked()
  })

  it('doesn’t keep checking a time once its service has gone', async () => {
    customer()
    stubPro()
    const { queryClient } = await review()

    const { offerings } = publicProvider()
    server.use(
      http.get('*/api/v1/providers/:id', () =>
        HttpResponse.json(publicProvider({ offerings: offerings.filter((o) => o.id === CLEAN) }))
      )
    )
    await act(() => queryClient.invalidateQueries())

    expect(await screen.findByText(/no longer offered/)).toBeInTheDocument()
    expect(button('Continue')).toBeEnabled()
  })

  it('goes back to the services when the service is paused while booking it', async () => {
    customer()
    stubPro()
    const all = publicProvider().offerings
    let paused = false
    server.use(
      http.get('*/api/v1/providers/:id', () =>
        HttpResponse.json(
          publicProvider({ offerings: paused ? all.filter((o) => o.id === CLEAN) : all })
        )
      ),
      http.post('*/api/v1/bookings', () => {
        paused = true
        return problem(409, 'Paused.', { offeringId: 'Paused.' })
      })
    )
    const { user } = await review()
    settle()
    await user.click(button('Send request'))

    await stepHeading(1)
    expect(screen.getByRole('alert')).toHaveTextContent('That service is no longer offered.')
    expect(screen.queryByRole('radio', { name: /leaking tap/ })).toBeNull()
    expect(screen.getByRole('radio', { name: /kitchen/ })).not.toBeChecked()
  })

  it('says the pro isn’t listed when they are suspended while booking', async () => {
    customer()
    stubPro()
    server.use(
      http.post('*/api/v1/bookings', () => {
        server.use(http.get('*/api/v1/providers/:id', () => problem(404, 'There is no such pro')))
        return problem(404, 'There is no such pro')
      })
    )
    const { user } = await review()
    settle()
    await user.click(button('Send request'))

    expect(
      await screen.findByRole('heading', { name: 'This pro isn’t listed' })
    ).toBeInTheDocument()
  })

  it('says so when the pro stops taking bookings while booking', async () => {
    customer()
    stubPro()
    server.use(
      http.post('*/api/v1/bookings', () => {
        server.use(
          http.get('*/api/v1/providers/:id', () =>
            HttpResponse.json(publicProvider({ bookable: false }))
          )
        )
        return problem(409, 'This pro is not taking bookings right now')
      })
    )
    const { user } = await review()
    settle()
    await user.click(button('Send request'))

    expect(
      await screen.findByRole('heading', { name: 'Not taking bookings right now' })
    ).toBeInTheDocument()
  })

  it('doesn’t prefill an address from a city the pro doesn’t serve', async () => {
    customer()
    stubPro()
    server.use(
      http.get('*/api/v1/me/address', () =>
        HttpResponse.json({ line1: '4 MG Road', city: 'Bengaluru', postalCode: '560001' })
      )
    )
    renderApp(`${chosen()}&step=2`)

    expect(await screen.findByText(/Your saved address is in Bengaluru/)).toBeInTheDocument()
    expect(screen.getByLabelText('House or flat, and street')).toHaveValue('')
    expect(screen.getByLabelText('PIN code')).toHaveValue('')
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Save as my address' })).not.toBeChecked()
    )
  })

  it('keeps no address the customer didn’t type', async () => {
    customer()
    stubPro()
    server.use(
      http.get('*/api/v1/me/address', () =>
        HttpResponse.json({ line1: '4 MG Road', city: 'Bengaluru', postalCode: '560001' })
      )
    )
    renderApp(`${chosen()}&step=2`)

    await screen.findByLabelText('House or flat, and street')
    // An empty form is no draft: it would stand in the way of a saved address later.
    expect(sessionStorage.length).toBe(0)
  })

  it('never shows an empty form that the saved address would then replace', async () => {
    customer()
    stubPro()
    let answer: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      answer = resolve
    })
    server.use(
      http.get('*/api/v1/me/address', async () => {
        await held
        return HttpResponse.json({ line1: '12 Marine Drive', city: 'Kochi', postalCode: '682001' })
      })
    )
    renderApp(`${chosen()}&step=2`)

    expect(await screen.findByText('Loading your address')).toBeInTheDocument()
    expect(screen.queryByLabelText('House or flat, and street')).toBeNull()
    expect(button('Continue')).toBeDisabled()
    answer()
    expect(await screen.findByText('12 Marine Drive')).toBeInTheDocument()
  })

  it('clears the chosen time when another day is picked', async () => {
    customer()
    stubPro()
    const later = localDate(new Date(Date.now() + 2 * 86_400_000), ZONE)
    server.use(
      http.get('*/api/v1/providers/:id/slots', () =>
        HttpResponse.json({
          timeZone: ZONE,
          durationMinutes: 60,
          bookable: true,
          days: [
            { date: tomorrow, starts: [NINE] },
            { date: later, starts: [`${later}T03:30:00Z`] },
          ],
        })
      )
    )
    const { user, router } = renderApp(`${chosen()}&step=1`)
    expect(await screen.findByRole('radio', { name: '9:00 am' })).toBeChecked()

    await pickDay(user, later)

    await waitFor(() => expect(query(router).get('start')).toBeNull())
    expect(screen.getByRole('radio', { name: '9:00 am' })).not.toBeChecked()
    await user.click(button('Continue'))
    expect(screen.getByRole('radio', { name: '9:00 am' })).toHaveFocus()
    expect(screen.getByRole('group', { name: /^Start time/ })).toHaveAccessibleDescription(
      'Choose a start time'
    )
  })

  it('keeps the chosen day when the length changes, while it is still free', async () => {
    customer()
    stubPro()
    const later = localDate(new Date(Date.now() + 2 * 86_400_000), ZONE)
    server.use(
      http.get('*/api/v1/providers/:id/slots', ({ request }) => {
        const minutes = Number(new URL(request.url).searchParams.get('durationMinutes'))
        const days = [tomorrow, later].map((date) => ({ date, starts: [`${date}T03:30:00Z`] }))
        // Five hours only fit tomorrow.
        return HttpResponse.json({
          timeZone: ZONE,
          durationMinutes: minutes,
          bookable: true,
          days: minutes >= 300 ? days.slice(0, 1) : days,
        })
      })
    )
    const { user } = renderApp(`${BOOK}?service=${CLEAN}`)
    await screen.findByRole('radio', { name: '9:00 am' })
    await pickDay(user, later)
    const group = () => screen.getByRole('group', { name: /^Start time/ })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Length' }), '180')
    await waitFor(() => expect(group()).toHaveAccessibleName(`Start time on ${longDate(later)}`))

    await user.selectOptions(screen.getByRole('combobox', { name: 'Length' }), '300')
    await waitFor(() => expect(group()).toHaveAccessibleName(`Start time on ${longDate(tomorrow)}`))
  })

  it('doesn’t vouch for the time until the new length’s free times arrive', async () => {
    customer()
    stubPro()
    let answer: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      answer = resolve
    })
    server.use(
      http.get('*/api/v1/providers/:id/slots', async ({ request }) => {
        const minutes = Number(new URL(request.url).searchParams.get('durationMinutes'))
        if (minutes === 90) await held
        return HttpResponse.json({
          timeZone: ZONE,
          durationMinutes: minutes,
          bookable: true,
          days: [{ date: tomorrow, starts: [NINE] }],
        })
      })
    )
    const sent = reviseOnce({
      title: 'Fix a leaking tap',
      pricingType: 'FIXED',
      unitPrice: 499,
      currency: 'INR',
      durationMinutes: 90,
      minimumDurationMinutes: null,
      bookedMinutes: 90,
      agreedPrice: 499,
      estimate: false,
    })
    const { user } = await review()
    settle()
    await user.click(button('Send request'))

    expect(await screen.findByRole('button', { name: 'Checking your time…' })).toBeDisabled()

    answer()
    await waitFor(() => expect(button('Agree and send')).toBeEnabled())
    expect(screen.getByText('9:00 am – 10:30 am')).toBeInTheDocument()
    expect(sent).toHaveLength(1)
  })

  it('starts the form afresh when another account signs in', async () => {
    customer()
    stubPro()
    const { user } = renderApp(`${chosen()}&step=2`)
    await user.type(await screen.findByLabelText('Note (optional)'), 'Gate code 4411')

    act(() => startSession(authResponse({ id: 'someone-else' })))

    await waitFor(() => expect(screen.getByLabelText('Note (optional)')).toHaveValue(''))
  })

  it('asks for what the first step is missing, and focuses it', async () => {
    customer()
    stubPro()
    const { user } = renderApp(BOOK)

    await screen.findByRole('radio', { name: /Fix a leaking tap/ })
    await user.click(button('Continue'))
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a service')
    expect(screen.getByRole('radio', { name: /Fix a leaking tap/ })).toHaveFocus()

    await user.click(screen.getByRole('radio', { name: /Fix a leaking tap/ }))
    await screen.findByRole('radio', { name: '9:00 am' })
    expect(screen.queryByText('Choose a service')).toBeNull()
    await user.click(button('Continue'))
    expect(screen.getByText('Choose a start time')).toBeInTheDocument()
  })

  it('checks the address before going on', async () => {
    customer()
    stubPro()
    server.use(http.get('*/api/v1/me/address', () => HttpResponse.json({})))
    const { user } = renderApp(`${chosen()}&step=2`)

    await user.type(await screen.findByLabelText('PIN code'), '12')
    await user.click(button('Continue'))

    expect(await screen.findByText('Enter the house or flat and street')).toBeInTheDocument()
    expect(screen.getByText('Enter a 6-digit PIN code')).toBeInTheDocument()
    expect(screen.getByLabelText('House or flat, and street')).toHaveFocus()
  })

  it('goes back to the address when the API refuses part of it', async () => {
    customer()
    stubPro()
    server.use(
      http.post('*/api/v1/bookings', () =>
        problem(400, 'Request validation failed', { citySlug: 'Choose a city this pro serves' })
      )
    )
    const { user } = await review()
    settle()
    await user.click(button('Send request'))

    await stepHeading(2)
    expect(await screen.findByText('Choose a city this pro serves')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('City')).toHaveFocus())
  })

  it('doesn’t replace the saved address with a different one unless asked', async () => {
    customer()
    stubPro()
    let sent: CreateBookingRequest | undefined
    server.use(
      http.post('*/api/v1/bookings', async ({ request }) => {
        sent = (await request.json()) as CreateBookingRequest
        return HttpResponse.json(booking(sent), { status: 201 })
      })
    )
    const { user, router } = renderApp(`${chosen()}&step=2`)

    await user.click(await screen.findByRole('button', { name: 'Use another address' }))
    const line1 = screen.getByLabelText('House or flat, and street')
    await waitFor(() => expect(line1).toHaveFocus())
    const save = screen.getByRole('checkbox', { name: 'Save as my address' })
    await waitFor(() => expect(save).not.toBeChecked())
    // Typing the saved address back in ticks it again; a choice the person makes stands.
    await user.type(line1, '12 Marine Drive')
    await user.type(screen.getByLabelText('PIN code'), '682001')
    await waitFor(() => expect(save).toBeChecked())
    await user.clear(line1)
    await user.type(line1, '4 Beach Road')
    await waitFor(() => expect(save).not.toBeChecked())
    await user.click(save)

    await user.click(button('Continue'))
    await stepHeading(3)
    settle()
    await user.click(button('Send request'))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent).toMatchObject({ addressLine1: '4 Beach Road', saveAddress: true })
  })

  it('explains when the customer has too many requests waiting', async () => {
    customer()
    stubPro()
    const detail =
      'You already have 2 requests waiting for this pro. Wait for an answer before asking for another time.'
    server.use(http.post('*/api/v1/bookings', () => problem(409, detail)))
    const { user } = await review()
    settle()
    await user.click(button('Send request'))

    const alert = await screen.findByText(/already have 2 requests waiting/)
    expect(alert.closest('[role="alert"]')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See my bookings' })).toHaveAttribute(
      'href',
      '/bookings'
    )
  })

  it('announces a length the API refuses, on the step that has it', async () => {
    customer()
    stubPro()
    server.use(
      http.post('*/api/v1/bookings', () =>
        problem(400, 'Request validation failed', {
          durationMinutes: 'Book at least 2 hours for this service',
        })
      )
    )
    const { user } = await review(HOURLY)
    settle()
    await user.click(button('Send request'))

    await stepHeading(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Book at least 2 hours for this service')
  })

  it('asks for another time, with fresh slots, when the chosen one was just taken', async () => {
    customer()
    const slotCalls = stubPro({ taken: [NINE] })
    server.use(
      http.post('*/api/v1/bookings', () =>
        problem(409, 'Someone else just booked this time. Choose another one.', {
          start: 'Someone else just booked this time. Choose another one.',
        })
      )
    )
    const { user, router } = await review()
    settle()
    await user.click(button('Send request'))

    const heading = await stepHeading(1)
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByRole('alert')).toHaveTextContent('Someone else just booked this time')
    await waitFor(() => expect(slotCalls.length).toBeGreaterThan(1))
    await waitFor(() => expect(screen.queryByRole('radio', { name: '9:00 am' })).toBeNull())
    expect(screen.getByRole('radio', { name: '9:30 am' })).not.toBeChecked()
    expect(query(router).get('start')).toBeNull()

    await user.click(screen.getByRole('radio', { name: '9:30 am' }))
    await user.click(button('Continue'))
    await stepHeading(3)
  })

  it('keeps what was typed through a failed refetch, and drops it once the pro is gone', async () => {
    customer()
    stubPro()
    const { user, queryClient } = renderApp(`${chosen()}&step=2`)
    await user.type(await screen.findByLabelText('Note (optional)'), 'Use the side gate')

    server.use(http.get('*/api/v1/providers/:id', () => problem(400, 'Something is off')))
    await act(() => queryClient.invalidateQueries())
    expect(screen.getByLabelText('Note (optional)')).toHaveValue('Use the side gate')

    server.use(http.get('*/api/v1/providers/:id', () => problem(404, 'There is no such pro')))
    await act(() => queryClient.invalidateQueries())
    expect(await screen.findByText('This pro isn’t listed')).toBeInTheDocument()
    expect(screen.queryByLabelText('Note (optional)')).not.toBeInTheDocument()
  })

  it('tells pros that booking is for customers', async () => {
    startSession(authResponse({ role: 'PROVIDER' }))
    stubPro()
    renderApp(BOOK)

    expect(
      await screen.findByRole('heading', { name: 'Booking is for customer accounts' })
    ).toBeInTheDocument()
  })
})

describe('my bookings', () => {
  it('lists the customer’s requests with their status', async () => {
    customer()
    const request = booking({
      providerId: PRO_ID,
      offeringId: TAP,
      start: NINE,
      addressLine1: '12 Marine Drive',
      citySlug: 'kochi',
      postalCode: '682001',
      expectedTerms: {
        title: 'Fix a leaking tap',
        pricingType: 'FIXED',
        currency: 'INR',
        price: 499,
        durationMinutes: 60,
      },
      expectedPrice: 499,
    })
    server.use(
      http.get('*/api/v1/bookings', ({ request: sent }) => {
        const group = new URL(sent.url).searchParams.get('group')
        return HttpResponse.json(page(group === 'OPEN' ? [request] : []))
      })
    )
    renderApp('/bookings')

    const row = await screen.findByRole('article', { name: 'Fix a leaking tap' })
    expect(within(row).getByText(/Ravi Kumar,/)).toBeInTheDocument()
    expect(within(row).getByText('Waiting for Ravi')).toBeInTheDocument()
    expect(within(row).getByRole('link')).toHaveAttribute('href', `/bookings/${BOOKING_ID}`)
  })
})
