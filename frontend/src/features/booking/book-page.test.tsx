import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NETWORK_ERROR } from '@/features/auth/server-errors'
import { localDate } from '@/features/discovery/format'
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

describe('booking a pro', () => {
  it('keeps what was typed through a failed refetch, and drops the form once the pro is gone', async () => {
    customer()
    stubPro()
    const { user, queryClient } = renderApp(`${BOOK}?service=${TAP}`)
    const note = await screen.findByLabelText('Note for Ravi')
    await user.type(note, 'Use the side gate')

    server.use(http.get('*/api/v1/providers/:id', () => problem(400, 'Something is off')))
    await act(() => queryClient.invalidateQueries())
    expect(screen.getByLabelText('Note for Ravi')).toHaveValue('Use the side gate')

    server.use(http.get('*/api/v1/providers/:id', () => problem(404, 'There is no such pro')))
    await act(() => queryClient.invalidateQueries())
    expect(await screen.findByText('This pro isn’t listed')).toBeInTheDocument()
    expect(screen.queryByLabelText('Note for Ravi')).not.toBeInTheDocument()
  })

  it('sends guests to log in and brings them back to their choices', async () => {
    endSession()
    stubPro()
    const path = `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    const { router } = renderApp(path)

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    const returnTo = new URLSearchParams(router.state.location.search).get('returnTo')
    const back = new URL(returnTo ?? '', 'http://localhost')
    expect(back.pathname).toBe(BOOK)
    expect(parseBookState(back.searchParams)).toEqual({
      service: TAP,
      duration: null,
      date: tomorrow,
      start: NINE,
    })
  })

  it('starts from a time picked on the pro’s page', async () => {
    customer()
    stubPro()
    const { user, router } = renderApp('/pros/' + PRO_ID)

    const slot = await screen.findByRole('link', { name: /^Book 9:00 am/ })
    await user.click(slot)

    await waitFor(() => expect(router.state.location.pathname).toBe(BOOK))
    expect(await screen.findByRole('radio', { name: /Fix a leaking tap/ })).toBeChecked()
    expect(await screen.findByRole('radio', { name: '9:00 am' })).toBeChecked()
  })

  it('shows hourly work as the rate times the hours, as an estimate', async () => {
    customer()
    stubPro()
    const { user } = renderApp(`${BOOK}?service=${CLEAN}`)

    const length = await screen.findByRole('combobox', { name: 'Length' })
    expect(within(length).getAllByRole('option')[0]).toHaveTextContent('2 hours')
    await user.selectOptions(length, '150')

    expect(screen.getByText(/₹350 an hour × 2 hr 30 min =/)).toBeInTheDocument()
    expect(screen.getByTestId('summary-total')).toHaveTextContent('₹875')
    expect(screen.getByText('Estimated price')).toBeInTheDocument()
  })

  it('sends the request with the prefilled address and opens the booking', async () => {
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

    await user.click(await screen.findByRole('radio', { name: /Fix a leaking tap/ }))
    expect(screen.getByTestId('summary-total')).toHaveTextContent('₹499')
    expect(screen.getByText('Fixed price')).toBeInTheDocument()
    await user.click(await screen.findByRole('radio', { name: '9:30 am' }))
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    expect(screen.getByLabelText('City')).toHaveDisplayValue('Kochi')
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /saved address/ })).toBeChecked()
    )
    await user.type(screen.getByLabelText('Note for Ravi'), 'Under the kitchen sink')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent).toMatchObject({
      providerId: PRO_ID,
      offeringId: TAP,
      start: NINE_THIRTY,
      addressLine1: '12 Marine Drive',
      citySlug: 'kochi',
      postalCode: '682001',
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
    expect(screen.getByText('Requested')).toBeInTheDocument()
    // The banner is for this visit: a reload or Back won't announce the request again.
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(screen.getByText('Request sent to Ravi')).toBeInTheDocument()
  })

  it('shows a price the pro raised meanwhile and books it with one click', async () => {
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
    const { user, router } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.type(screen.getByLabelText('Note for Ravi'), 'Under the sink')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Ravi changed this service')
    expect(alert).toHaveTextContent(/Price:\s*₹499 → , now ₹800/)
    expect(screen.getByTestId('summary-total')).toHaveTextContent('₹800')
    expect(alert).toHaveTextContent('Your time, address and note are kept.')
    // Everything entered is still there.
    expect(screen.getByRole('radio', { name: '9:00 am' })).toBeChecked()
    expect(screen.getByLabelText('Note for Ravi')).toHaveValue('Under the sink')

    await user.click(within(alert).getByRole('button', { name: 'Book at ₹800' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent).toHaveLength(2)
    expect(sent[0]).toMatchObject({ expectedPrice: 499 })
    expect(sent[1]).toMatchObject({
      start: NINE,
      ...ADDRESS,
      note: 'Under the sink',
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
    const { user, router } = renderApp(
      `${BOOK}?service=${CLEAN}&duration=150&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    expect(screen.getByTestId('summary-total')).toHaveTextContent('₹875')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/Shortest booking:\s*2 hours → , now 4 hours/)
    expect(alert).toHaveTextContent(/Your booking:\s*2 hr 30 min → , now 4 hours/)
    expect(alert).toHaveTextContent(/Estimated total:\s*₹875 → , now ₹1,400/)
    expect(screen.getByRole('combobox', { name: 'Length' })).toHaveValue('240')
    expect(new URLSearchParams(router.state.location.search).get('duration')).toBe('240')
    expect(await screen.findByRole('radio', { name: '9:00 am' })).toBeChecked()

    await user.click(within(alert).getByRole('button', { name: 'Book at ₹1,400 (estimate)' }))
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
    const { user } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const alert = await screen.findByText('Ravi changed this service')
    expect(alert.closest('[role="alert"]')).toHaveTextContent(
      /Length:\s*1 hour → , now 1 hr 30 min/
    )
    // 9:00 doesn't fit 90 minutes: the time step says so, and booking asks for a new time.
    const card = alert.closest('[role="alert"]') as HTMLElement
    await waitFor(() => expect(card).toHaveTextContent('Choose another time, then book.'))
    expect(card).not.toHaveTextContent('Your time, address and note are kept')
    expect(
      screen.getByText('The times below are up to date.', { exact: false })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Book at ₹499' }))
    expect(screen.getByRole('heading', { name: /When should they come/ })).toHaveFocus()
    expect(sent).toHaveLength(1)

    await user.click(screen.getByRole('radio', { name: '9:30 am' }))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]).toMatchObject({
      start: NINE_THIRTY,
      expectedTerms: { pricingType: 'FIXED', price: 499, durationMinutes: 90 },
      expectedPrice: 499,
    })
  })

  it('drops the changed-terms alert, and its price, once a choice changes', async () => {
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
    const { user } = renderApp(
      `${BOOK}?service=${CLEAN}&duration=150&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await screen.findByRole('button', { name: 'Book at ₹1,000 (estimate)' })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Length' }), '180')

    expect(screen.getByTestId('summary-total')).toHaveTextContent('₹1,200')
    expect(screen.queryByRole('button', { name: /^Book at/ })).toBeNull()
    expect(screen.queryByText('Ravi changed this service')).toBeNull()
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
    const { user, router } = renderApp(
      `${BOOK}?service=${CLEAN}&duration=150&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const agree = { name: 'Book at ₹833.33 (estimate)' }
    await user.click(await screen.findByRole('button', agree))
    expect(await screen.findByText(NETWORK_ERROR)).toBeInTheDocument()
    await user.click(screen.getByRole('button', agree))
    expect(await screen.findByText(/Something went wrong on our side/)).toBeInTheDocument()
    expect(screen.queryByText(NETWORK_ERROR)).toBeNull()
    await user.click(screen.getByRole('button', agree))

    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent.map((body) => body.expectedPrice)).toEqual([875, 833.32, 833.32, 833.32])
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
    const { user } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    onlineManager.setOnline(false)
    try {
      await user.click(screen.getByRole('button', { name: 'Send request' }))

      expect(await screen.findByText(NETWORK_ERROR)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled()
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
    const { user, router } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await user.click(await screen.findByRole('button', { name: 'Book at ₹800' }))

    const again = await screen.findByRole('button', { name: 'Book at ₹900' })
    expect(screen.getByRole('alert')).toHaveTextContent(/Price:\s*₹800 → , now ₹900/)
    await user.click(again)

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
    renderApp(`${BOOK}?service=${TAP}`)

    const services = await screen.findByRole('group', { name: 'Service' })
    expect(within(services).getByRole('alert')).toHaveTextContent(
      'Ravi no longer offers that service. Choose another.'
    )
    expect(within(services).getByRole('radio', { name: /kitchen/ })).not.toBeChecked()
    expect(screen.getByTestId('summary-total')).toHaveTextContent('–')
  })

  it('doesn’t keep checking a time once its service has gone', async () => {
    customer()
    stubPro()
    const { queryClient } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    expect(await screen.findByRole('radio', { name: '9:00 am' })).toBeChecked()

    const { offerings } = publicProvider()
    server.use(
      http.get('*/api/v1/providers/:id', () =>
        HttpResponse.json(publicProvider({ offerings: offerings.filter((o) => o.id === CLEAN) }))
      )
    )
    await act(() => queryClient.invalidateQueries())

    expect(await screen.findByText(/no longer offers that service/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled()
  })

  it('leaves nothing chosen when the service is paused while booking it', async () => {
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
    const { user } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const services = screen.getByRole('group', { name: 'Service' })
    expect(await within(services).findByRole('alert')).toHaveTextContent(
      'Ravi no longer offers that service. Choose another.'
    )
    expect(within(services).queryByRole('radio', { name: /leaking tap/ })).toBeNull()
    expect(within(services).getByRole('radio', { name: /kitchen/ })).not.toBeChecked()
  })

  it('doesn’t prefill an address from a city the pro doesn’t serve', async () => {
    customer()
    stubPro()
    server.use(
      http.get('*/api/v1/me/address', () =>
        HttpResponse.json({ line1: '4 MG Road', city: 'Bengaluru', postalCode: '560001' })
      )
    )
    renderApp(BOOK)

    expect(await screen.findByText(/Your saved address is in Bengaluru/)).toBeInTheDocument()
    expect(screen.getByLabelText('House or flat, and street')).toHaveValue('')
    expect(screen.getByLabelText('PIN code')).toHaveValue('')
    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: /saved address/ })).not.toBeChecked()
    )
  })

  it('keeps what was typed while the saved address was still loading', async () => {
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
    const { user, queryClient } = renderApp(BOOK)

    const line1 = await screen.findByLabelText('House or flat, and street')
    await user.type(line1, '4 Beach Road')
    answer()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    // The hint about replacing the saved address shows the response has reached the page.
    await screen.findByText('Make this my saved address for next time.', { exact: false })
    expect(line1).toHaveValue('4 Beach Road')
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
    const { user, router } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    expect(await screen.findByRole('radio', { name: '9:00 am' })).toBeChecked()

    await user.click(screen.getAllByRole('radio', { name: /1 free time/ })[1] as HTMLElement)

    expect(new URLSearchParams(router.state.location.search).get('start')).toBeNull()
    expect(screen.getByRole('radio', { name: '9:00 am' })).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(screen.getByRole('heading', { name: /When should they come/ })).toHaveFocus()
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
    const { user } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Checking that your time still works')
    expect(alert).not.toHaveTextContent('Your time, address and note are kept')
    expect(screen.getByRole('button', { name: 'Book at ₹499' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Checking your time…' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: '9:00 am' })).toBeChecked()

    answer()
    await waitFor(() => expect(alert).toHaveTextContent('Your time, address and note are kept'))
    expect(screen.getByRole('radio', { name: '9:00 am' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Send request' })).toBeEnabled()
    expect(sent).toHaveLength(1)
  })

  it('starts the form afresh when another account signs in', async () => {
    customer()
    stubPro()
    const { user } = renderApp(BOOK)
    await user.type(await screen.findByLabelText('Note for Ravi'), 'Gate code 4411')

    act(() => startSession(authResponse({ id: 'someone-else' })))

    expect(await screen.findByLabelText('Note for Ravi')).toHaveValue('')
  })

  it('reports every missing step at once and focuses the first', async () => {
    customer()
    stubPro()
    server.use(http.get('*/api/v1/me/address', () => HttpResponse.json({})))
    const { user } = renderApp(BOOK)

    await screen.findByRole('radio', { name: /Fix a leaking tap/ })
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const services = await screen.findByRole('group', { name: 'Service' })
    expect(within(services).getByRole('alert')).toHaveTextContent('Choose a service')
    expect(screen.getByText('Enter the house or flat and street')).toBeInTheDocument()
    expect(screen.getByText('Enter a 6-digit PIN code')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /What do you need/ })).toHaveFocus()

    // With the service and time chosen, focus goes to the first address problem.
    await user.click(screen.getByRole('radio', { name: /Fix a leaking tap/ }))
    await user.click(await screen.findByRole('radio', { name: '9:00 am' }))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(screen.getByLabelText('House or flat, and street')).toHaveFocus())
    expect(within(services).queryByRole('alert')).toBeNull()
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
    const { user, router } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )

    const line1 = await screen.findByLabelText('House or flat, and street')
    await waitFor(() => expect(line1).toHaveValue('12 Marine Drive'))
    const save = screen.getByRole('checkbox', { name: /saved address/ })
    // The tick follows the prefill by an effect, so a slow machine can see it a moment late.
    await waitFor(() => expect(save).toBeChecked())
    await user.clear(line1)
    await user.type(line1, '4 Beach Road')
    expect(save).not.toBeChecked()
    // Going back to the saved address ticks it again; a choice the person makes stands.
    await user.clear(line1)
    await user.type(line1, '12 Marine Drive')
    expect(save).toBeChecked()
    await user.clear(line1)
    await user.type(line1, '4 Beach Road')
    await user.click(save)
    expect(save).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Send request' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/bookings/${BOOKING_ID}`))
    expect(sent).toMatchObject({ addressLine1: '4 Beach Road', saveAddress: true })
  })

  it('explains when the customer has too many requests waiting', async () => {
    customer()
    stubPro()
    const detail =
      'You already have 2 requests waiting for this pro. Wait for an answer before asking for another time.'
    server.use(http.post('*/api/v1/bookings', () => problem(409, detail)))
    const { user } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )

    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const alert = await screen.findByText(/already have 2 requests waiting/)
    expect(alert.closest('[role="alert"]')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See my bookings' })).toHaveAttribute(
      'href',
      '/bookings'
    )
    expect(screen.getByRole('radio', { name: '9:00 am' })).toBeChecked()
  })

  it('announces a length the API refuses', async () => {
    customer()
    stubPro()
    server.use(
      http.post('*/api/v1/bookings', () =>
        problem(400, 'Request validation failed', {
          durationMinutes: 'Book at least 2 hours for this service',
        })
      )
    )
    const { user } = renderApp(
      `${BOOK}?service=${CLEAN}&duration=120&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )

    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Book at least 2 hours for this service'
    )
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
    const { user, router } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )

    expect(await screen.findByRole('radio', { name: '9:00 am' })).toBeChecked()
    await waitFor(() =>
      expect(screen.getByLabelText('House or flat, and street')).toHaveValue('12 Marine Drive')
    )
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    const alert = await screen.findByText(/Someone else just booked this time/)
    expect(alert.closest('[role="alert"]')).toBeInTheDocument()
    await waitFor(() => expect(slotCalls.length).toBeGreaterThan(1))
    await waitFor(() => expect(screen.queryByRole('radio', { name: '9:00 am' })).toBeNull())
    expect(screen.getByRole('radio', { name: '9:30 am' })).not.toBeChecked()
    expect(router.state.location.pathname).toBe(BOOK)
    expect(new URLSearchParams(router.state.location.search).get('start')).toBeNull()
    expect(screen.getByRole('heading', { name: /When should they come/ })).toHaveFocus()
  })

  it('checks the address before sending', async () => {
    customer()
    stubPro()
    server.use(http.get('*/api/v1/me/address', () => HttpResponse.json({})))
    const { user } = renderApp(
      `${BOOK}?service=${TAP}&date=${tomorrow}&start=${encodeURIComponent(NINE)}`
    )

    await user.type(await screen.findByLabelText('PIN code'), '12')
    await user.click(screen.getByRole('button', { name: 'Send request' }))

    expect(await screen.findByText('Enter the house or flat and street')).toBeInTheDocument()
    expect(screen.getByText('Enter a 6-digit PIN code')).toBeInTheDocument()
    expect(screen.getByLabelText('House or flat, and street')).toHaveFocus()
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
        return HttpResponse.json(page(group === 'REQUESTED' ? [request] : []))
      })
    )
    renderApp('/bookings')

    const row = await screen.findByRole('link', { name: /Fix a leaking tap/ })
    expect(within(row).getByText('Requested')).toBeInTheDocument()
    expect(within(row).getByText(/with Ravi Kumar/)).toBeInTheDocument()
    expect(row).toHaveAttribute('href', `/bookings/${BOOKING_ID}`)
  })
})
