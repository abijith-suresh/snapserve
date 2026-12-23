import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/render'
import { HttpResponse, http, page, problem, proCard, server } from '@/test/server'

/** Records the query string of every search the page sends. */
function recordSearches(respond: () => Response = () => HttpResponse.json(page([proCard()]))) {
  const sent: URLSearchParams[] = []
  server.use(
    http.get('*/api/v1/providers', ({ request }) => {
      sent.push(new URL(request.url).searchParams)
      return respond()
    })
  )
  return sent
}

describe('pro search', () => {
  it('searches with the filters in the URL and shows the results', async () => {
    const sent = recordSearches(() =>
      HttpResponse.json(page([proCard()], { page: 1, totalItems: 14, totalPages: 2 }))
    )
    renderApp('/pros?category=plumbing&city=kochi&q=tap&sort=rating&page=2')

    const link = await screen.findByRole('link', { name: 'Ravi Kumar' })
    expect(link).toHaveAttribute('href', '/pros/7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002')
    expect(screen.getByText('14 pros')).toBeInTheDocument()

    const card = link.closest('article') as HTMLElement
    expect(within(card).getByText('4.8')).toBeInTheDocument()
    expect(within(card).getByText('(12 reviews)')).toBeInTheDocument()
    expect(within(card).getByText('₹499')).toBeInTheDocument()
    expect(document.title).toBe('Plumbing pros in Kochi | SnapServe')

    const query = sent.at(-1)
    expect(Object.fromEntries(query ?? [])).toEqual({
      category: 'plumbing',
      city: 'kochi',
      q: 'tap',
      sort: 'RATING',
      page: '1',
      size: '12',
    })
    expect(screen.getByRole('searchbox', { name: 'Search by name or job' })).toHaveValue('tap')
    expect(
      within(screen.getByRole('navigation', { name: 'Filter by service' })).getByRole('link', {
        name: 'Plumbing',
      })
    ).toHaveAttribute('aria-current', 'true')
  })

  it('prices hourly work by the hour and flags pros not yet taking bookings', async () => {
    recordSearches(() =>
      HttpResponse.json(
        page([
          proCard({
            startingPrice: {
              amount: 900,
              currency: 'INR',
              pricingType: 'HOURLY',
              rate: 450,
              durationMinutes: 120,
            },
            bookable: false,
          }),
        ])
      )
    )
    renderApp('/pros')

    const link = await screen.findByRole('link', { name: 'Ravi Kumar' })
    const card = link.closest('article') as HTMLElement
    expect(card).toHaveTextContent('From ₹900 for 2 hours')
    expect(within(card).getByText('Not taking bookings yet')).toBeInTheDocument()
  })

  it('keeps words typed but not yet sent when the city changes', async () => {
    recordSearches()
    const { user, router } = renderApp('/pros')
    await screen.findByRole('link', { name: 'Ravi Kumar' })

    await user.type(screen.getByRole('searchbox'), ' geyser ')
    await user.selectOptions(screen.getByLabelText('City'), 'kochi')
    expect(router.state.location.search).toBe('?city=kochi&q=geyser')
    expect(screen.getByRole('searchbox')).toHaveValue('geyser')
  })

  // Shown on a phone in place of the chips.
  it('chooses the service from the search box too, keeping words not yet sent', async () => {
    recordSearches()
    const { user, router } = renderApp('/pros?page=3')
    await screen.findByRole('link', { name: 'Ravi Kumar' })
    const service = screen.getByRole('combobox', { name: 'Service' })
    await within(service).findByRole('option', { name: 'Cleaning' })
    // The same services as the chips, from one list.
    const chips = within(screen.getByRole('navigation', { name: 'Filter by service' }))
    expect(
      within(service)
        .getAllByRole('option')
        .map((item) => item.textContent)
    ).toEqual(chips.getAllByRole('link').map((item) => item.textContent))

    await user.type(screen.getByRole('searchbox'), 'sofa')
    await user.selectOptions(service, 'cleaning')
    expect(router.state.location.search).toBe('?category=cleaning&q=sofa')
    expect(screen.getByRole('combobox', { name: 'Service' })).toHaveValue('cleaning')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Service' }), 'All services')
    expect(router.state.location.search).toBe('?q=sofa')
  })

  it('jumps to the top for a new page, but leaves back and forward to scroll restoration', async () => {
    recordSearches(() => HttpResponse.json(page([proCard()], { totalItems: 30, totalPages: 3 })))
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    try {
      const { user, router } = renderApp('/pros')
      await screen.findByRole('link', { name: 'Ravi Kumar' })

      await user.click(screen.getByRole('link', { name: /Next/ }))
      await waitFor(() => expect(router.state.location.search).toBe('?page=2'))
      await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 0 }))

      scrollTo.mockClear()
      await router.navigate(-1)
      // The router restores the old position once the page has rendered; wait for that commit.
      await waitFor(() => expect(scrollTo).toHaveBeenCalled())
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(router.state.location.search).toBe('')
      expect(scrollTo).not.toHaveBeenCalledWith({ top: 0 })
    } finally {
      scrollTo.mockRestore()
    }
  })

  it('keeps every change in the URL, so back and forward work', async () => {
    recordSearches()
    const { user, router } = renderApp('/pros?page=3')
    await screen.findByRole('link', { name: 'Ravi Kumar' })

    await user.selectOptions(screen.getByLabelText('City'), 'kochi')
    expect(router.state.location.search).toBe('?city=kochi')

    await user.type(screen.getByRole('searchbox'), 'leaking tap')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(router.state.location.search).toBe('?city=kochi&q=leaking+tap')

    await user.selectOptions(screen.getByLabelText('Sort by'), 'PRICE_LOW')
    expect(router.state.location.search).toBe('?city=kochi&q=leaking+tap&sort=price-low')

    await user.click(
      within(screen.getByRole('navigation', { name: 'Filter by service' })).getByRole('link', {
        name: 'Cleaning',
      })
    )
    expect(router.state.location.search).toBe(
      '?category=cleaning&city=kochi&q=leaking+tap&sort=price-low'
    )

    await router.navigate(-2)
    await waitFor(() => expect(router.state.location.search).toBe('?city=kochi&q=leaking+tap'))
    await router.navigate(-1)
    await waitFor(() => expect(screen.getByRole('searchbox')).toHaveValue(''))
    expect(screen.getByLabelText('City')).toHaveValue('kochi')
  })

  it('pages through results with real links', async () => {
    recordSearches(() =>
      HttpResponse.json(page([proCard()], { page: 0, totalItems: 30, totalPages: 3 }))
    )
    renderApp('/pros?city=kochi')
    const pages = await screen.findByRole('navigation', { name: 'Pages of results' })

    expect(within(pages).getByRole('link', { name: /Next/ })).toHaveAttribute(
      'href',
      '/pros?city=kochi&page=2'
    )
    expect(within(pages).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(within(pages).queryByRole('link', { name: /Previous/ })).not.toBeInTheDocument()
  })

  it('suggests a wider search when nothing matches', async () => {
    recordSearches(() => HttpResponse.json(page([])))
    renderApp('/pros?category=plumbing&city=kochi&q=tap')

    expect(
      await screen.findByRole('heading', { name: 'No plumbing pros in Kochi match' })
    ).toBeInTheDocument()
    expect(screen.getByText('0 pros')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Search without “tap”' })).toHaveAttribute(
      'href',
      '/pros?category=plumbing&city=kochi'
    )
    // One way out at a time: the words first.
    expect(screen.queryByRole('link', { name: 'Try every city' })).not.toBeInTheDocument()
  })

  it('explains an old link to a service that is no longer listed', async () => {
    recordSearches(() =>
      problem(400, 'Request validation failed', { category: 'Choose one of the listed services' })
    )
    renderApp('/pros?category=astrology')

    expect(
      await screen.findByRole('heading', { name: 'That service isn’t listed' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See every service' })).toHaveAttribute('href', '/pros')
  })

  it('offers a retry when the search fails, keeping the filters', async () => {
    let calls = 0
    recordSearches(() => {
      calls += 1
      return calls === 1
        ? problem(500, 'Unexpected server error')
        : HttpResponse.json(page([proCard()]))
    })
    const { user } = renderApp('/pros?city=kochi')

    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('Pros couldn’t be loaded')).toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'Ravi Kumar' })).toBeInTheDocument()
  })

  it('describes what is on screen by its own filters until new results arrive', async () => {
    let release: (() => void) | undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.get('*/api/v1/providers', async ({ request }) => {
        if (new URL(request.url).searchParams.get('category') !== 'cleaning') {
          return HttpResponse.json(page([]))
        }
        await held
        return HttpResponse.json(page([proCard()]))
      })
    )
    const { router } = renderApp('/pros?category=plumbing')
    await screen.findByRole('heading', { name: 'No plumbing pros match' })

    await router.navigate('/pros?category=cleaning')
    // Never "No cleaning pros match" on the way to a list of them.
    expect(screen.getByRole('heading', { name: 'No plumbing pros match' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'No cleaning pros match' })
    ).not.toBeInTheDocument()
    release?.()
    expect(await screen.findByRole('link', { name: 'Ravi Kumar' })).toBeInTheDocument()
  })

  it('never shows a slug where a name is about to arrive', async () => {
    recordSearches()
    let release: (() => void) | undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.get('*/api/v1/categories', async () => {
        await held
        return HttpResponse.json([{ id: 'c1', name: 'Plumbing', slug: 'plumbing' }])
      })
    )
    renderApp('/pros?category=plumbing')
    await screen.findByRole('link', { name: 'Ravi Kumar' })

    expect(document.title).not.toContain('plumbing')
    expect(screen.queryByText('plumbing')).not.toBeInTheDocument()
    release?.()
    await waitFor(() => expect(document.title).toBe('Plumbing pros | SnapServe'))
  })
})
