import { act, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/render'
import { HttpResponse, http, page, problem, proCard, publicProvider, server } from '@/test/server'
import { localDate } from './format'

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
    expect(within(reviews).getByText('5 stars: 1 review')).toBeInTheDocument()
    expect(within(reviews).getByRole('button', { name: 'Show more reviews' })).toBeInTheDocument()
  })

  it('shows the next free times for the chosen service', async () => {
    const durations = stubPro()
    const { user } = renderApp(PRO)

    const card = await screen.findByRole('region', { name: 'Next available' })
    const tomorrow = await within(card).findByRole('tab', { name: /^Tomorrow/ })
    expect(tomorrow).toHaveAttribute('aria-selected', 'true')
    expect(within(card).getByText('9:00 am')).toBeInTheDocument()
    expect(within(card).getByText('9:30 am')).toBeInTheDocument()
    expect(durations).toEqual([60])

    await user.click(within(card).getByRole('radio', { name: 'Deep clean a kitchen' }))
    await waitFor(() => expect(durations).toContain(120))

    const later = within(card).getAllByRole('tab')[1] as HTMLElement
    await user.click(later)
    expect(later).toHaveAttribute('aria-selected', 'true')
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

    await user.click(within(card).getByRole('radio', { name: 'Deep clean a kitchen' }))
    // The old times stay on screen, so nothing jumps, but lead nowhere.
    expect(within(card).getByText('9:00 am')).toBeInTheDocument()
    expect(within(card).queryByRole('link', { name: /^Book 9:00 am/ })).toBeNull()

    answer()
    const link = await within(card).findByRole('link', { name: /^Book 9:00 am/ })
    expect(link.getAttribute('href')).toContain('service=30000000-0000-4000-8000-000000000002')
  })

  it('moves between days with the arrow keys and announces only a short summary', async () => {
    stubPro()
    const { user } = renderApp(PRO)

    const card = await screen.findByRole('region', { name: 'Next available' })
    const [first, second] = (await within(card).findAllByRole('tab')) as [HTMLElement, HTMLElement]
    expect(first).toHaveAttribute('tabindex', '0')
    expect(second).toHaveAttribute('tabindex', '-1')
    expect(within(card).getByRole('status')).toHaveTextContent(/^2 free times, Tomorrow, /)

    first.focus()
    await user.keyboard('{ArrowRight}')
    expect(second).toHaveFocus()
    expect(second).toHaveAttribute('aria-selected', 'true')
    expect(second).toHaveAttribute('tabindex', '0')
    expect(first).toHaveAttribute('tabindex', '-1')

    await user.keyboard('{ArrowRight}')
    expect(first).toHaveFocus()
    await user.keyboard('{End}')
    expect(second).toHaveFocus()
    await user.keyboard('{Home}')
    expect(first).toHaveFocus()

    // The times are listed for reading, not offered as buttons before booking exists.
    expect(within(card).queryByRole('button', { name: '9:00 am' })).not.toBeInTheDocument()
    expect(card.querySelectorAll('[aria-live]')).toHaveLength(0)
  })

  it('starts with the shortest service, whatever order the pro listed them in', async () => {
    const durations = stubPro({ offerings: [...publicProvider().offerings].reverse() })
    renderApp(PRO)

    const card = await screen.findByRole('region', { name: 'Next available' })
    await within(card).findByRole('tab', { name: /^Tomorrow/ })
    expect(within(card).getByRole('radio', { name: 'Fix a leaking tap' })).toBeChecked()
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

    await user.click(within(card).getByRole('radio', { name: 'Deep clean a kitchen' }))
    expect(await within(card).findByText('Too long for one visit.')).toBeInTheDocument()
    expect(within(card).getByText(/works at most 1 hr 30 min in one go/)).toBeInTheDocument()
    expect(within(card).getByRole('status')).toHaveTextContent('No working stretch is long enough')
  })

  it('shows a week of days first and offers the later ones', async () => {
    stubPro()
    server.use(
      http.get('*/api/v1/providers/:id/slots', ({ request }) =>
        HttpResponse.json(
          slots(Number(new URL(request.url).searchParams.get('durationMinutes')), 10)
        )
      )
    )
    const { user } = renderApp(PRO)

    const card = await screen.findByRole('region', { name: 'Next available' })
    await within(card).findByRole('tab', { name: /^Tomorrow/ })
    expect(within(card).getAllByRole('tab')).toHaveLength(7)

    await user.click(within(card).getByRole('button', { name: '3 more days' }))
    expect(within(card).getAllByRole('tab')).toHaveLength(10)
    await user.click(within(card).getByRole('button', { name: 'Show fewer days' }))
    expect(within(card).getAllByRole('tab')).toHaveLength(7)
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
    expect(screen.getByText(/Ravi is new here/)).toBeInTheDocument()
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
