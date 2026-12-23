import { act, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render'
import { HttpResponse, http, page, problem, proCard, publicProvider, server } from '@/test/server'
import { localDate, longDate } from './format'

const PRO = '/pros/7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002'
const ZONE = 'Asia/Kolkata'

function daysFromNow(days: number): string {
  return localDate(new Date(Date.now() + days * 86_400_000), ZONE)
}

/** Free times at 09:00 and 09:30 India time on `dayCount` days from tomorrow (2 by default). */
function slots(durationMinutes: number, dayCount = 2) {
  return {
    timeZone: ZONE,
    durationMinutes,
    bookable: true,
    longestStretchMinutes: 480,
    days: Array.from({ length: dayCount }, (_, index) => index + 1).map((offset) => {
      const date = daysFromNow(offset)
      return { date, starts: [`${date}T03:30:00Z`, `${date}T04:00:00Z`] }
    }),
  }
}

const CLEAN = '30000000-0000-4000-8000-000000000002'

const heading = (days: number) => longDate(daysFromNow(days))

/** A day on the card's calendar, `days` from today. */
const dayButton = (card: HTMLElement, days: number) =>
  within(card).getByRole('button', {
    name: new RegExp(`^${longDate(daysFromNow(days), 'numeric')}, `),
  })

const dayCell = (card: HTMLElement, days: number) => dayButton(card, days).closest('td')

/** Turns the calendar on to the month of that day, if today's month ends before it. */
async function showMonthOf(user: UserEvent, card: HTMLElement, days: number) {
  const month = (offset: number) => daysFromNow(offset).slice(0, 7)
  // It opens on tomorrow's month.
  for (let turns = 1; turns <= days; turns++) {
    if (month(turns) !== month(turns - 1) && turns > 1) {
      await user.click(within(card).getByRole('button', { name: 'Next month' }))
    }
  }
}

function stubPro(overrides: Parameters<typeof publicProvider>[0] = {}) {
  const durations: number[] = []
  server.use(
    http.get('*/api/v1/providers/:id', () => HttpResponse.json(publicProvider(overrides))),
    http.get('*/api/v1/providers/:id/slots', ({ request }) => {
      const minutes = Number(new URL(request.url).searchParams.get('durationMinutes'))
      durations.push(minutes)
      return HttpResponse.json(slots(minutes))
    }),
    http.get('*/api/v1/providers/:id/reviews', () =>
      HttpResponse.json(
        page(
          [
            {
              id: 'r1',
              authorName: 'Asha R.',
              rating: 5,
              comment: 'Fixed the tap in twenty minutes.',
              createdAt: '2026-11-02T10:00:00Z',
              reply: { body: 'Thank you, Asha!', createdAt: '2026-11-03T10:00:00Z' },
            },
          ],
          { size: 5, totalItems: 2, totalPages: 2 }
        )
      )
    )
  )
  return durations
}

describe('a pro’s public page', () => {
  it('says the pro isn’t listed once a refetch finds them gone', async () => {
    stubPro()
    const { queryClient } = renderApp(PRO)
    expect(await screen.findByRole('heading', { level: 1, name: 'Ravi Kumar' })).toBeInTheDocument()

    server.use(http.get('*/api/v1/providers/:id', () => problem(404, 'There is no such pro')))
    await act(() => queryClient.invalidateQueries())

    expect(await screen.findByText('This pro isn’t listed')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Ravi Kumar' })).not.toBeInTheDocument()
  })

  it('shows who the pro is, their services and prices, and reviews', async () => {
    stubPro()
    renderApp(PRO)

    expect(await screen.findByRole('heading', { level: 1, name: 'Ravi Kumar' })).toBeInTheDocument()
    expect(screen.getByText('Kochi')).toBeInTheDocument()
    expect(screen.getByText('10 years')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'About Ravi' })).toBeInTheDocument()

    const services = screen.getByRole('region', { name: 'Services and prices' })
    const tap = within(services)
      .getByRole('heading', { name: 'Fix a leaking tap' })
      .closest('article') as HTMLElement
    expect(within(tap).getByText('₹499')).toBeInTheDocument()
    expect(within(tap).getByText('Takes about 1 hour')).toBeInTheDocument()
    const clean = within(services)
      .getByRole('heading', { name: 'Deep clean a kitchen' })
      .closest('article') as HTMLElement
    expect(within(clean).getByText('per hour')).toBeInTheDocument()
    expect(within(clean).getByText('At least 2 hours, from ₹700')).toBeInTheDocument()

    const reviews = screen.getByRole('region', { name: 'Reviews' })
    expect(await within(reviews).findByText('Fixed the tap in twenty minutes.')).toBeInTheDocument()
    expect(within(reviews).getByText('Reply from Ravi')).toBeInTheDocument()
    expect(within(reviews).getByRole('button', { name: 'Show more reviews' })).toBeInTheDocument()
  })

  it('shows the next free times for the chosen service', async () => {
    const durations = stubPro()
    const { user } = renderApp(PRO)

    const card = await screen.findByRole('region', { name: 'Next available' })
    expect(await within(card).findByRole('heading', { name: heading(1) })).toBeInTheDocument()
    expect(dayCell(card, 1)).toHaveAttribute('aria-selected', 'true')
    expect(within(card).getByText('9:00 am')).toBeInTheDocument()
    expect(within(card).getByText('9:30 am')).toBeInTheDocument()
    expect(durations).toEqual([60])

    await user.selectOptions(within(card).getByRole('combobox', { name: 'Service' }), CLEAN)
    await waitFor(() => expect(durations).toContain(120))
  })

  it('keeps the chosen day when the service changes, if it is still free', async () => {
    const durations = stubPro()
    const { user } = renderApp(PRO)
    const card = await screen.findByRole('region', { name: 'Next available' })
    await within(card).findByRole('grid')

    await showMonthOf(user, card, 2)
    await user.click(dayButton(card, 2))
    expect(within(card).getByRole('heading', { name: heading(2) })).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'Book Ravi' }).getAttribute('href')).toContain(
      `date=${daysFromNow(2)}`
    )

    await user.selectOptions(within(card).getByRole('combobox', { name: 'Service' }), CLEAN)
    await waitFor(() => expect(durations).toContain(120))
    await waitFor(() =>
      expect(within(card).getByRole('link', { name: /^Book 9:00 am/ })).toHaveAttribute(
        'href',
        expect.stringContaining(`service=${CLEAN}`)
      )
    )
    expect(dayCell(card, 2)).toHaveAttribute('aria-selected', 'true')
    expect(within(card).getByRole('heading', { name: heading(2) })).toBeInTheDocument()
  })

  it('never links a newly picked service to the previous one’s times', async () => {
    stubPro()
    let answer: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      answer = resolve
    })
    server.use(
      http.get('*/api/v1/providers/:id/slots', async ({ request }) => {
        const minutes = Number(new URL(request.url).searchParams.get('durationMinutes'))
        if (minutes === 120) await held
        return HttpResponse.json(slots(minutes))
      })
    )
    const { user } = renderApp(PRO)
    const card = await screen.findByRole('region', { name: 'Next available' })
    await within(card).findAllByRole('link', { name: /^Book 9:00 am/ })

    await user.selectOptions(within(card).getByRole('combobox', { name: 'Service' }), CLEAN)
    // The old times stay on screen, so nothing jumps, but lead nowhere.
    expect(within(card).getByText('9:00 am')).toBeInTheDocument()
    expect(within(card).queryByRole('link', { name: /^Book 9:00 am/ })).toBeNull()

    answer()
    const link = await within(card).findByRole('link', { name: /^Book 9:00 am/ })
    expect(link.getAttribute('href')).toContain(`service=${CLEAN}`)
  })

  it('announces only a short summary when the day changes', async () => {
    stubPro()
    const { user } = renderApp(PRO)
    const card = await screen.findByRole('region', { name: 'Next available' })
    await within(card).findByRole('grid')
    expect(within(card).getByRole('status')).toHaveTextContent(
      `2 free times, ${longDate(daysFromNow(1))}`
    )

    await showMonthOf(user, card, 2)
    await user.click(dayButton(card, 2))
    expect(within(card).getByRole('status')).toHaveTextContent(
      `2 free times, ${longDate(daysFromNow(2))}`
    )
    // The times lead on to booking as links, not buttons.
    expect(within(card).queryByRole('button', { name: '9:00 am' })).not.toBeInTheDocument()
  })

  it('starts with the shortest service, whatever order the pro listed them in', async () => {
    const durations = stubPro({ offerings: [...publicProvider().offerings].reverse() })
    renderApp(PRO)

    const card = await screen.findByRole('region', { name: 'Next available' })
    await within(card).findByRole('grid')
    expect(within(card).getByRole('combobox', { name: 'Service' })).toHaveDisplayValue(
      'Fix a leaking tap'
    )
    expect(durations).toEqual([60])
  })

  it('tells a job too long for any working stretch apart from a full diary', async () => {
    stubPro()
    server.use(
      http.get('*/api/v1/providers/:id/slots', ({ request }) => {
        const minutes = Number(new URL(request.url).searchParams.get('durationMinutes'))
        return HttpResponse.json({ ...slots(minutes), longestStretchMinutes: 90, days: [] })
      })
    )
    const { user } = renderApp(PRO)

    const card = await screen.findByRole('region', { name: 'Next available' })
    expect(await within(card).findByText('Fully booked for the next 30 days.')).toBeInTheDocument()

    await user.selectOptions(within(card).getByRole('combobox', { name: 'Service' }), CLEAN)
    expect(await within(card).findByText('Too long for one visit.')).toBeInTheDocument()
    expect(within(card).getByText(/works at most 1 hr 30 min in one go/)).toBeInTheDocument()
    expect(within(card).getByRole('status')).toHaveTextContent('No working stretch is long enough')
  })

  it('offers every free day on the calendar, however many there are', async () => {
    stubPro()
    server.use(
      http.get('*/api/v1/providers/:id/slots', ({ request }) =>
        HttpResponse.json(
          slots(Number(new URL(request.url).searchParams.get('durationMinutes')), 30)
        )
      )
    )
    const { user } = renderApp(PRO)
    const card = await screen.findByRole('region', { name: 'Next available' })
    await within(card).findByRole('grid')

    await showMonthOf(user, card, 30)
    await user.click(dayButton(card, 30))
    expect(within(card).getByRole('heading', { name: heading(30) })).toBeInTheDocument()
  })

  it('says when a pro has no hours to book', async () => {
    const durations = stubPro({ bookable: false })
    renderApp(PRO)

    expect(await screen.findByText('Not taking bookings right now.')).toBeInTheDocument()
    expect(durations).toEqual([])
  })

  it('invites patience when a pro has no reviews yet', async () => {
    let asked = false
    stubPro({
      rating: {
        count: 0,
        distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0 })),
      },
    })
    server.use(
      http.get('*/api/v1/providers/:id/reviews', () => {
        asked = true
        return HttpResponse.json(page([]))
      })
    )
    renderApp(PRO)

    expect(await screen.findByText('No reviews yet', { selector: 'p' })).toBeInTheDocument()
    expect(asked).toBe(false)
  })

  it('treats a hidden or unknown pro as not listed', async () => {
    server.use(http.get('*/api/v1/providers/:id', () => problem(404, 'There is no such pro')))
    renderApp(PRO)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This pro isn’t listed' })
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Find a pro' })
    ).toHaveAttribute('href', '/pros')
  })

  it('does not ask the API about a malformed link', async () => {
    renderApp('/pros/not-a-pro')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This pro isn’t listed' })
    ).toBeInTheDocument()
  })

  it('links back to the search the visitor came from', async () => {
    stubPro()
    server.use(http.get('*/api/v1/providers', () => HttpResponse.json(page([proCard()]))))
    const { user, router } = renderApp('/pros?city=kochi')
    await user.click(await screen.findByRole('link', { name: 'Ravi Kumar' }))
    await user.click(await screen.findByRole('link', { name: 'Back to results' }))
    expect(router.state.location.search).toBe('?city=kochi')
  })
})
