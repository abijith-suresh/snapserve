import { onlineManager } from '@tanstack/react-query'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bookingKeys } from '@/features/booking/api'
import { discoveryKeys } from '@/features/discovery/api'
import { reviewKeys } from '@/features/review/api'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, page, problem, proProfile, server } from '@/test/server'
import type { AdminAccount, AdminCategory, AdminOverview, AdminPro, AdminReview } from './api'

const admin = () => startSession(authResponse({ role: 'ADMIN', displayName: 'Admin One' }))

const PRO: AdminPro = {
  id: 'p1',
  displayName: 'Ravi Kumar',
  headline: 'Licensed plumber',
  bio: 'Ten years of fixing leaks.',
  yearsExperience: 10,
  joinedAt: '2026-03-01T10:00:00Z',
  cities: [{ id: 'c1', slug: 'kochi', name: 'Kochi' }],
  services: [
    {
      title: 'Fix a leaking tap',
      categoryName: 'Plumbing',
      pricingType: 'FIXED',
      price: 499,
      durationMinutes: 60,
    },
  ],
  rating: 4.5,
  reviewCount: 2,
}

const ACCOUNT: AdminAccount = {
  id: 'a1',
  displayName: 'Asha Rao',
  email: 'asha@example.com',
  role: 'CUSTOMER',
  createdAt: '2026-12-01T10:00:00Z',
}

const REVIEW: AdminReview = {
  id: 'r1',
  customerName: 'Asha Rao',
  proId: 'p1',
  proName: 'Ravi Kumar',
  rating: 1,
  comment: 'Rude words',
  createdAt: '2026-12-10T10:00:00Z',
}

const category = (name: string, overrides: Partial<AdminCategory> = {}): AdminCategory => ({
  id: name.toLowerCase(),
  slug: name.toLowerCase(),
  name,
  active: true,
  serviceCount: 1,
  ...overrides,
})

afterEach(() => onlineManager.setOnline(true))

describe('who gets in', () => {
  it.each([
    ['CUSTOMER', '/bookings'],
    ['PROVIDER', '/pro/dashboard'],
  ] as const)('sends a %s to their own home', async (role, home) => {
    startSession(authResponse({ role }))
    server.use(http.get('*/api/v1/bookings', () => HttpResponse.json(page([]))))
    const { router } = renderApp('/admin/people')
    await waitFor(() => expect(router.state.location.pathname).toBe(home))
  })

  it('sends a visitor to log in and back', async () => {
    endSession()
    const { router } = renderApp('/admin/reviews')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?returnTo=%2Fadmin%2Freviews')
  })
})

describe('the overview', () => {
  const overview: AdminOverview = {
    accounts: [
      { role: 'CUSTOMER', total: 12, suspended: 1 },
      { role: 'PROVIDER', total: 20, suspended: 2 },
      { role: 'ADMIN', total: 1, suspended: 0 },
    ],
    bookings: [
      { status: 'REQUESTED', count: 4 },
      { status: 'COMPLETED', count: 30 },
    ],
    topCategories: [{ slug: 'plumbing', name: 'Plumbing', bookings: 18 }],
    prosWaiting: 5,
    hiddenReviews: 2,
  }

  it('shows the numbers and links to what needs attention', async () => {
    admin()
    server.use(http.get('*/api/v1/admin/overview', () => HttpResponse.json(overview)))
    renderApp('/admin')

    expect(await screen.findByRole('link', { name: /Pros to approve\s*5/ })).toHaveAttribute(
      'href',
      '/admin/pros'
    )
    expect(screen.getByRole('link', { name: 'Suspended accounts' })).toHaveAttribute(
      'href',
      '/admin/people?status=SUSPENDED'
    )
    expect(screen.getByRole('link', { name: 'Hidden reviews' })).toHaveAttribute(
      'href',
      '/admin/reviews?visibility=HIDDEN'
    )
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(screen.getByText('18')).toBeInTheDocument()
  })

  it('offers a retry when it can’t load', async () => {
    admin()
    server.use(http.get('*/api/v1/admin/overview', () => problem(500, 'Unexpected server error')))
    const { user } = renderApp('/admin')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The numbers couldn’t be loaded')
    server.use(http.get('*/api/v1/admin/overview', () => HttpResponse.json(overview)))
    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Most booked services')).toBeInTheDocument()
  })
})

describe('approving pros', () => {
  beforeEach(() => admin())

  it('approves a pro and refreshes what customers see', async () => {
    let waiting = [PRO]
    server.use(
      http.get('*/api/v1/admin/pros', () => HttpResponse.json(page(waiting))),
      http.put('*/api/v1/admin/pros/p1/approval', () => {
        waiting = []
        return new HttpResponse(null, { status: 204 })
      })
    )
    const { user, queryClient } = renderApp('/admin/pros')
    queryClient.setQueryData(discoveryKeys.provider('p1'), {})

    await user.click(await screen.findByRole('button', { name: 'Review Ravi Kumar' }))
    expect(screen.getByText('Ten years of fixing leaks.')).toBeVisible()
    expect(screen.getByText('₹499, 1 hour')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Approve Ravi Kumar' }))

    expect(await screen.findByText('Nobody is waiting')).toBeInTheDocument()
    expect(screen.getByText('Ravi Kumar is approved.')).toBeInTheDocument()
    expect(queryClient.getQueryState(discoveryKeys.provider('p1'))?.isInvalidated).toBe(true)
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Pros to approve' })).toHaveFocus()
    )
  })

  it('sends a pro back only with a reason', async () => {
    const seen: unknown[] = []
    let waiting = [PRO]
    server.use(
      http.get('*/api/v1/admin/pros', () => HttpResponse.json(page(waiting))),
      http.post('*/api/v1/admin/pros/p1/send-back', async ({ request }) => {
        seen.push(await request.json())
        waiting = []
        return new HttpResponse(null, { status: 204 })
      })
    )
    const { user } = renderApp('/admin/pros')

    await user.click(await screen.findByRole('button', { name: 'Review Ravi Kumar' }))
    const open = screen.getByRole('button', { name: 'Send Ravi Kumar back' })
    await user.click(open)
    const reason = screen.getByRole('textbox', { name: 'What should they change?' })
    expect(reason).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(open).toHaveFocus()

    await user.click(open)
    await user.click(screen.getByRole('button', { name: 'Send back' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Tell the pro what to change')
    expect(seen).toEqual([])

    await user.type(
      screen.getByRole('textbox', { name: 'What should they change?' }),
      '  Add a photo. '
    )
    await user.click(screen.getByRole('button', { name: 'Send back' }))

    expect(await screen.findByText('Ravi Kumar was sent back.')).toBeInTheDocument()
    expect(seen).toEqual([{ reason: 'Add a photo.' }])
    expect(await screen.findByText('Nobody is waiting')).toBeInTheDocument()
  })

  it('says why when the pro was decided on meanwhile', async () => {
    server.use(
      http.get('*/api/v1/admin/pros', () => HttpResponse.json(page([PRO]))),
      http.put('*/api/v1/admin/pros/p1/approval', () =>
        problem(409, 'This pro was sent back. They have to send their profile in again first.')
      )
    )
    const { user } = renderApp('/admin/pros')

    await user.click(await screen.findByRole('button', { name: 'Review Ravi Kumar' }))
    await user.click(screen.getByRole('button', { name: 'Approve Ravi Kumar' }))

    expect(await screen.findByText(/This pro was sent back/)).toBeInTheDocument()
  })
})

describe('accounts', () => {
  beforeEach(() => admin())

  it('searches and filters through the URL', async () => {
    const asked: string[] = []
    server.use(
      http.get('*/api/v1/admin/accounts', ({ request }) => {
        asked.push(new URL(request.url).search)
        return HttpResponse.json(page([ACCOUNT]))
      })
    )
    const { user, router } = renderApp('/admin/people')

    await user.type(await screen.findByRole('searchbox'), 'asha{Enter}')
    await user.click(
      within(screen.getByRole('navigation', { name: 'Status' })).getByRole('link', {
        name: 'Suspended',
      })
    )
    await waitFor(() => expect(router.state.location.search).toBe('?q=asha&status=SUSPENDED'))
    await waitFor(() => expect(asked.at(-1)).toBe('?q=asha&status=SUSPENDED&page=0'))
  })

  it('names the person and their address before suspending or reinstating', async () => {
    let account = ACCOUNT
    const seen: string[] = []
    server.use(
      http.get('*/api/v1/admin/accounts', () => HttpResponse.json(page([account]))),
      http.put('*/api/v1/admin/accounts/a1/suspension', () => {
        seen.push('suspend')
        account = { ...ACCOUNT, suspendedAt: '2026-12-22T10:00:00Z' }
        return new HttpResponse(null, { status: 204 })
      }),
      http.delete('*/api/v1/admin/accounts/a1/suspension', () => {
        seen.push('reinstate')
        account = ACCOUNT
        return new HttpResponse(null, { status: 204 })
      })
    )
    const { user } = renderApp('/admin/people')

    await user.click(await screen.findByRole('button', { name: 'Suspend Asha Rao' }))
    const dialog = screen.getByRole('dialog', { name: 'Suspend Asha Rao?' })
    expect(dialog).toHaveTextContent('up to 15 minutes')
    expect(dialog).toHaveTextContent('Their bookings stay as they are')
    expect(dialog).toHaveTextContent('asha@example.com')
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }))

    await user.click(await screen.findByRole('button', { name: 'Reinstate Asha Rao' }))
    const back = screen.getByRole('dialog', { name: 'Reinstate Asha Rao?' })
    expect(back).toHaveTextContent('asha@example.com')
    await user.click(within(back).getByRole('button', { name: 'Reinstate account' }))
    expect(await screen.findByRole('button', { name: 'Suspend Asha Rao' })).toBeInTheDocument()
    expect(seen).toEqual(['suspend', 'reinstate'])
  })

  it('can’t act on the previous filter’s rows while the next ones load', async () => {
    let arrive: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      arrive = resolve
    })
    server.use(
      http.get('*/api/v1/admin/accounts', async ({ request }) => {
        if (!new URL(request.url).searchParams.has('status')) {
          return HttpResponse.json(page([ACCOUNT]))
        }
        await held
        return HttpResponse.json(
          page([{ ...ACCOUNT, id: 'a2', displayName: 'Binu Das', email: 'binu@example.com' }])
        )
      })
    )
    const { user } = renderApp('/admin/people')

    expect(await screen.findByRole('button', { name: 'Suspend Asha Rao' })).toBeEnabled()
    await user.click(
      within(screen.getByRole('navigation', { name: 'Status' })).getByRole('link', {
        name: 'Active',
      })
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Suspend Asha Rao' })).toBeDisabled()
    )
    expect(screen.getByText('Loading accounts')).toBeInTheDocument()

    arrive()
    expect(await screen.findByRole('button', { name: 'Suspend Binu Das' })).toBeEnabled()
    expect(screen.queryByText('Loading accounts')).not.toBeInTheDocument()
  })

  it('reports a failure at once when offline, and keeps the question open', async () => {
    server.use(http.get('*/api/v1/admin/accounts', () => HttpResponse.json(page([ACCOUNT]))))
    server.use(http.put('*/api/v1/admin/accounts/a1/suspension', () => HttpResponse.error()))
    const { user } = renderApp('/admin/people')

    await user.click(await screen.findByRole('button', { name: 'Suspend Asha Rao' }))
    onlineManager.setOnline(false)
    await user.click(screen.getByRole('button', { name: 'Suspend account' }))
    expect(await screen.findByText(/SnapServe couldn’t be reached/)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('offers no suspension for admins', async () => {
    server.use(
      http.get('*/api/v1/admin/accounts', () =>
        HttpResponse.json(page([{ ...ACCOUNT, role: 'ADMIN' as const }]))
      )
    )
    renderApp('/admin/people')
    expect(await screen.findByText(ACCOUNT.displayName)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Suspend/ })).not.toBeInTheDocument()
  })
})

describe('reviews', () => {
  beforeEach(() => admin())

  it('hides after asking and shows who hid it', async () => {
    let review = REVIEW
    server.use(
      http.get('*/api/v1/admin/reviews', () => HttpResponse.json(page([review]))),
      http.put('*/api/v1/admin/reviews/r1/hidden', () => {
        review = { ...REVIEW, hiddenAt: '2026-12-22T10:00:00Z', hiddenByName: 'Admin One' }
        return new HttpResponse(null, { status: 204 })
      })
    )
    const { user, queryClient } = renderApp('/admin/reviews')
    const elsewhere = [reviewKeys.mine('p1'), bookingKeys.one('c1', 'b1')]
    for (const key of elsewhere) queryClient.setQueryData(key, {})

    await user.click(
      await screen.findByRole('button', { name: 'Hide Asha Rao’s review of Ravi Kumar' })
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('leaves Ravi Kumar’s page and rating')
    await user.click(within(dialog).getByRole('button', { name: 'Hide review' }))

    expect(await screen.findByText(/by Admin One on 22 Dec 2026/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Unhide Asha Rao’s review of Ravi Kumar' })
    ).toBeInTheDocument()
    for (const key of elsewhere) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true)
  })

  it('has an empty state per filter', async () => {
    server.use(http.get('*/api/v1/admin/reviews', () => HttpResponse.json(page([]))))
    renderApp('/admin/reviews?visibility=HIDDEN')
    expect(await screen.findByText('No hidden reviews')).toBeInTheDocument()
  })
})

describe('categories', () => {
  let list: AdminCategory[]

  beforeEach(() => {
    admin()
    list = [category('Plumbing'), category('Cleaning'), category('Painting', { active: false })]
    server.use(http.get('*/api/v1/admin/categories', () => HttpResponse.json(list)))
  })

  it('reorders with buttons, sending the whole order', async () => {
    const sent: unknown[] = []
    server.use(
      http.put('*/api/v1/admin/categories/order', async ({ request }) => {
        const { ids } = (await request.json()) as { ids: string[] }
        sent.push(ids)
        list = ids.map((id) => list.find((item) => item.id === id) as AdminCategory)
        return new HttpResponse(null, { status: 204 })
      })
    )
    const { user } = renderApp('/admin/categories')

    expect(await screen.findByRole('button', { name: 'Move Plumbing up' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Move Cleaning up' }))

    expect(await screen.findByText('Cleaning moved to position 1 of 3.')).toBeInTheDocument()
    expect(sent).toEqual([['cleaning', 'plumbing', 'painting']])
    // At the top now, so focus moves to the button that still does something.
    expect(screen.getByRole('button', { name: 'Move Cleaning down' })).toHaveFocus()
  })

  it('puts the old order back when the change and the refetch both fail', async () => {
    server.use(
      http.put('*/api/v1/admin/categories/order', () => {
        server.use(http.get('*/api/v1/admin/categories', () => HttpResponse.error()))
        return HttpResponse.error()
      })
    )
    const { user } = renderApp('/admin/categories')

    await user.click(await screen.findByRole('button', { name: 'Move Cleaning up' }))

    expect(await screen.findByText(/SnapServe couldn’t be reached/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Move Plumbing up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Cleaning up' })).toBeEnabled()
  })

  it('puts a duplicate name on the field', async () => {
    server.use(
      http.post('*/api/v1/admin/categories', () =>
        problem(409, 'A category with this name already exists', {
          name: 'A category with this name already exists',
        })
      )
    )
    const { user } = renderApp('/admin/categories')

    await user.click(await screen.findByRole('button', { name: 'Add category' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Name'), 'plumbing')
    await user.click(within(dialog).getByRole('button', { name: 'Add category' }))

    const name = within(dialog).getByLabelText('Name')
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'))
    expect(name).toHaveAccessibleDescription('A category with this name already exists')
    expect(name).toHaveFocus()
  })

  it('asks before deactivating, and activates without asking', async () => {
    const sent: unknown[] = []
    server.use(
      http.patch('*/api/v1/admin/categories/:id', async ({ request, params }) => {
        sent.push([params.id, await request.json()])
        return HttpResponse.json(category('Plumbing'))
      })
    )
    const { user } = renderApp('/admin/categories')

    await user.click(await screen.findByRole('button', { name: 'Edit Plumbing' }))
    await user.click(screen.getByRole('button', { name: 'Deactivate' }))
    const dialog = screen.getByRole('dialog', { name: 'Deactivate Plumbing?' })
    expect(dialog).toHaveTextContent('1 service uses it')
    expect(dialog).toHaveTextContent('paused ones can’t be resumed')
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Edit Plumbing' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Edit Painting' }))
    await user.click(screen.getByRole('button', { name: 'Activate Painting' }))

    await waitFor(() =>
      expect(sent).toEqual([
        ['plumbing', { active: false }],
        ['painting', { active: true }],
      ])
    )
  })
})

it('lists cities with how many pros work there', async () => {
  admin()
  server.use(
    http.get('*/api/v1/admin/cities', () =>
      HttpResponse.json([
        { id: 'c1', slug: 'kochi', name: 'Kochi', state: 'Kerala', active: true, proCount: 3 },
      ])
    )
  )
  renderApp('/admin/cities')
  expect(await screen.findByText(/3 pros work there/)).toBeInTheDocument()
})

describe('what customers and pros see', () => {
  it('lists only the categories the catalog offers on the home page and footer', async () => {
    endSession()
    server.use(
      http.get('*/api/v1/categories', () =>
        HttpResponse.json([{ id: 'x', slug: 'plumbing', name: 'Pipes and taps' }])
      )
    )
    renderApp('/')
    await waitFor(() =>
      expect(screen.getAllByRole('link', { name: /Pipes and taps/ })).toHaveLength(2)
    )
    expect(screen.queryByRole('link', { name: /Electrical/ })).not.toBeInTheDocument()
  })

  it('offers every service from the footer when the catalog can’t be loaded', async () => {
    endSession()
    server.use(http.get('*/api/v1/categories', () => problem(400, 'No')))
    renderApp('/')
    const footer = await screen.findByRole('navigation', { name: 'Services' })
    expect(
      await within(footer).findByRole('link', { name: 'Browse all services' })
    ).toHaveAttribute('href', '/pros')
  })

  it('says so on the home page when no services are listed', async () => {
    endSession()
    server.use(http.get('*/api/v1/categories', () => HttpResponse.json([])))
    renderApp('/')
    expect(await screen.findByText('No services are listed yet')).toBeInTheDocument()
  })

  it('lets a pro keep or drop a city that has been retired', async () => {
    startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
    server.use(
      http.get('*/api/v1/providers/me/profile', () =>
        HttpResponse.json(proProfile({ cities: [{ id: 'gone', slug: 'mysuru', name: 'Mysuru' }] }))
      )
    )
    const { user } = renderApp('/settings/profile')

    const retired = await screen.findByRole('checkbox', { name: /Mysuru\s*No longer offered/ })
    expect(retired).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: /Bengaluru/ }))
    expect(retired).toBeChecked()
    await user.click(retired)
    expect(retired).not.toBeChecked()
  })
})
