import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import {
  authResponse,
  CATEGORIES,
  CITIES,
  HttpResponse,
  http,
  newProProfile,
  offering,
  problem,
  proProfile,
  server,
} from '@/test/server'

function signedInPro() {
  startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
}

describe('offering form', () => {
  it('asks for a price and duration for a fixed-price service', async () => {
    let sent: unknown
    server.use(
      http.post('*/api/v1/providers/me/offerings', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(offering(), { status: 201 })
      })
    )
    signedInPro()
    const { user, router } = renderApp('/pro/services/new')

    await user.click(await screen.findByRole('radio', { name: 'Electrical' }))
    await user.type(screen.getByLabelText('Service title'), 'Install a ceiling fan')
    await user.type(screen.getByLabelText('Price'), '0')
    await user.click(screen.getByRole('button', { name: 'Add service' }))
    expect(screen.getByLabelText('Price')).toHaveAccessibleDescription('Enter an amount above ₹0')

    await user.clear(screen.getByLabelText('Price'))
    await user.type(screen.getByLabelText('Price'), '12.345')
    await user.click(screen.getByRole('button', { name: 'Add service' }))
    expect(screen.getByLabelText('Price')).toHaveAccessibleDescription(
      'Enter an amount like 499 or 499.50'
    )

    await user.clear(screen.getByLabelText('Price'))
    await user.type(screen.getByLabelText('Price'), '799')
    await user.selectOptions(screen.getByLabelText('How long it takes'), '120')

    const preview = screen.getByRole('figure', { name: 'How customers will see this service' })
    expect(within(preview).getByText('Install a ceiling fan')).toBeInTheDocument()
    expect(within(preview).getByText('₹799')).toBeInTheDocument()
    expect(within(preview).getByText('fixed price')).toBeInTheDocument()
    expect(within(preview).getByText('Takes about 2 hours')).toBeInTheDocument()
    expect(within(preview).getByText('Electrical')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add service' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/pro/services'))
    expect(sent).toEqual({
      categoryId: CATEGORIES[1]?.id,
      title: 'Install a ceiling fan',
      description: '',
      pricingType: 'FIXED',
      price: 799,
      durationMinutes: 120,
    })
  })

  it('asks for a rate and a shortest booking for an hourly service', async () => {
    let sent: unknown
    server.use(
      http.post('*/api/v1/providers/me/offerings', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(offering({ pricingType: 'HOURLY' }), { status: 201 })
      })
    )
    signedInPro()
    const { user } = renderApp('/pro/services/new')

    await user.click(await screen.findByRole('radio', { name: 'Cleaning' }))
    await user.type(screen.getByLabelText('Service title'), 'Deep clean')
    await user.click(screen.getByRole('radio', { name: /Hourly rate/ }))

    expect(screen.queryByLabelText('How long it takes')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add service' }))
    expect(screen.getByLabelText('Hourly rate')).toHaveAccessibleDescription(
      'Enter your hourly rate'
    )

    await user.type(screen.getByLabelText('Hourly rate'), '350')
    await user.selectOptions(screen.getByLabelText('Shortest booking'), '180')

    const preview = screen.getByRole('figure', { name: 'How customers will see this service' })
    expect(within(preview).getByText('per hour')).toBeInTheDocument()
    expect(within(preview).getByText('At least 3 hours, from ₹1,050')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add service' }))
    await waitFor(() =>
      expect(sent).toEqual({
        categoryId: CATEGORIES[2]?.id,
        title: 'Deep clean',
        description: '',
        pricingType: 'HOURLY',
        price: 350,
        minimumDurationMinutes: 180,
      })
    )
  })

  it('puts a duplicate title on the title field', async () => {
    server.use(
      http.post('*/api/v1/providers/me/offerings', () =>
        problem(409, 'You already have a service with this title', {
          title: 'You already have a service with this title',
        })
      )
    )
    signedInPro()
    const { user } = renderApp('/pro/services/new')

    await user.click(await screen.findByRole('radio', { name: 'Plumbing' }))
    await user.type(screen.getByLabelText('Service title'), 'Fix a leaking tap')
    await user.type(screen.getByLabelText('Price'), '499')
    await user.click(screen.getByRole('button', { name: 'Add service' }))

    const title = screen.getByLabelText('Service title')
    await waitFor(() =>
      expect(title).toHaveAccessibleDescription(/You already have a service with this title/)
    )
    expect(title).toHaveFocus()
  })

  it('edits a service, switching it to hourly', async () => {
    let sent: unknown
    server.use(
      http.patch('*/api/v1/providers/me/offerings/:id', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(offering({ pricingType: 'HOURLY', price: 300 }))
      })
    )
    signedInPro()
    const { user, router } = renderApp(`/pro/services/${offering().id}`)

    const title = await screen.findByLabelText('Service title')
    expect(title).toHaveValue('Fix a leaking tap')
    expect(await screen.findByRole('radio', { name: 'Plumbing' })).toBeChecked()
    expect(screen.getByLabelText('How long it takes')).toHaveValue('60')

    await user.click(screen.getByRole('radio', { name: /Hourly rate/ }))
    await user.clear(screen.getByLabelText('Hourly rate'))
    await user.type(screen.getByLabelText('Hourly rate'), '300')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/pro/services'))
    expect(sent).toMatchObject({ pricingType: 'HOURLY', price: 300, minimumDurationMinutes: 60 })
    expect(sent).not.toHaveProperty('durationMinutes')
  })

  it('fetches the categories again when the one chosen turns out to be retired', async () => {
    let listed = CATEGORIES
    server.use(
      http.get('*/api/v1/categories', () => HttpResponse.json(listed)),
      http.post('*/api/v1/providers/me/offerings', () => {
        listed = CATEGORIES.slice(0, 1)
        return problem(400, 'Request validation failed', {
          categoryId: 'Choose one of the listed categories',
        })
      })
    )
    signedInPro()
    const { user } = renderApp('/pro/services/new')

    await user.click(await screen.findByRole('radio', { name: 'Electrical' }))
    await user.type(screen.getByLabelText('Service title'), 'Install a ceiling fan')
    await user.type(screen.getByLabelText('Price'), '799')
    await user.click(screen.getByRole('button', { name: 'Add service' }))

    await waitFor(() =>
      expect(screen.queryByRole('radio', { name: 'Electrical' })).not.toBeInTheDocument()
    )
    expect(screen.getByText('Choose one of the listed categories')).toBeInTheDocument()
  })

  it('keeps showing a retired category the service is in', async () => {
    const retired = { id: '10000000-0000-4000-8000-000000000099', slug: 'masonry', name: 'Masonry' }
    server.use(
      http.get('*/api/v1/providers/me/offerings', () =>
        HttpResponse.json([offering({ category: retired })])
      )
    )
    signedInPro()
    renderApp(`/pro/services/${offering().id}`)

    expect(await screen.findByRole('radio', { name: /Masonry\s*No longer listed/ })).toBeChecked()
    expect(screen.getByText(/This category is no longer listed/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Plumbing' })).not.toBeChecked()
  })
})

describe('services page', () => {
  it('lists services and pauses one', async () => {
    let sent: unknown
    server.use(
      http.patch('*/api/v1/providers/me/offerings/:id', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(offering({ active: false }))
      })
    )
    signedInPro()
    const { user } = renderApp('/pro/services')

    const row = (await screen.findByRole('heading', { name: 'Fix a leaking tap' })).closest('li')
    if (!row) throw new Error('service row not found')
    expect(within(row).getByText('₹499')).toBeInTheDocument()
    expect(within(row).getByText('Takes about 1 hour')).toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: 'Pause' }))

    expect(
      await screen.findByText('Paused “Fix a leaking tap”. Customers can’t book it for now.')
    ).toBeVisible()
    expect(sent).toEqual({ active: false })
    expect(within(row).getByText('Paused')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Resume' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Every service is paused')
  })

  it('invites a pro without services to add one', async () => {
    server.use(http.get('*/api/v1/providers/me/offerings', () => HttpResponse.json([])))
    signedInPro()
    renderApp('/pro/services')

    expect(await screen.findByRole('heading', { name: 'No services yet' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add a service' })).toHaveAttribute(
      'href',
      '/pro/services/new'
    )
  })
})

describe('profile page', () => {
  it('lets go of a newly chosen city that was retired before saving', async () => {
    let listed = CITIES
    let sent: { cityIds: string[] } | undefined
    server.use(
      http.get('*/api/v1/cities', () => HttpResponse.json(listed)),
      http.put('*/api/v1/providers/me/profile', async ({ request }) => {
        sent = (await request.json()) as { cityIds: string[] }
        listed = CITIES.filter((city) => city.name !== 'Chennai')
        return problem(400, 'Request validation failed', {
          cityIds: 'Choose from the listed cities',
        })
      })
    )
    signedInPro()
    const { user } = renderApp('/pro/profile')

    await user.click(await screen.findByRole('checkbox', { name: /Chennai/ }))
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: /Chennai/ })).not.toBeInTheDocument()
    )
    // It was the only change, so dropping it leaves nothing to save.
    expect(sent?.cityIds).toHaveLength(2)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled())
  })

  it('saves the profile and cities', async () => {
    let sent: { cityIds?: string[]; headline?: string } | undefined
    server.use(
      http.put('*/api/v1/providers/me/profile', async ({ request }) => {
        sent = (await request.json()) as typeof sent
        return HttpResponse.json(proProfile())
      })
    )
    signedInPro()
    const { user } = renderApp('/pro/profile')

    const headline = await screen.findByLabelText('Headline')
    expect(headline).toHaveValue('Licensed plumber for leaks and fittings')
    expect(await screen.findByRole('checkbox', { name: /Bengaluru/ })).toBeChecked()

    await user.click(screen.getByRole('checkbox', { name: /Bengaluru/ }))
    await user.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(screen.getByText('Choose at least one city')).toBeInTheDocument()
    expect(sent).toBeUndefined()

    await user.click(screen.getByRole('checkbox', { name: /Chennai/ }))
    await user.clear(headline)
    await user.type(headline, 'Plumber and fitter')
    await user.click(screen.getByRole('button', { name: 'Save profile' }))

    expect(await screen.findByText('Profile saved')).toBeVisible()
    expect(sent?.cityIds).toEqual(['20000000-0000-4000-8000-000000000002'])
    expect(sent?.headline).toBe('Plumber and fitter')
  })
})

describe('pro area guards', () => {
  for (const path of ['/pro/services', '/pro/services/new', '/pro/profile', '/pro/dashboard']) {
    it(`sends a pro who hasn’t finished set-up from ${path} to onboarding`, async () => {
      server.use(
        http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(newProProfile()))
      )
      signedInPro()
      const { router } = renderApp(path)

      await waitFor(() => expect(router.state.location.pathname).toBe('/pro/onboarding'))
    })
  }

  it('shows a pro mid-onboarding only the way back to set-up', async () => {
    server.use(http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(newProProfile())))
    signedInPro()
    renderApp('/pro/onboarding')

    const banner = screen.getByRole('banner')
    expect(await within(banner).findByRole('link', { name: 'Finish set-up' })).toHaveAttribute(
      'href',
      '/pro/onboarding'
    )
    expect(within(banner).queryByRole('link', { name: 'Services' })).not.toBeInTheDocument()
    expect(within(banner).queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument()
  })

  it('shows a pro no pro links until their profile has loaded', async () => {
    let release: (() => void) | undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.get('*/api/v1/providers/me/profile', async () => {
        await held
        return HttpResponse.json(newProProfile())
      })
    )
    signedInPro()
    renderApp('/pro/onboarding')

    const banner = screen.getByRole('banner')
    for (const name of ['Dashboard', 'Services', 'Bookings', 'My profile', 'Finish set-up']) {
      expect(within(banner).queryByRole('link', { name })).not.toBeInTheDocument()
    }

    release?.()
    expect(await within(banner).findByRole('link', { name: 'Finish set-up' })).toBeInTheDocument()
    expect(within(banner).queryByRole('link', { name: 'Services' })).not.toBeInTheDocument()
  })

  it('shows a set-up pro the full pro navigation', async () => {
    signedInPro()
    renderApp('/pro/services')

    const banner = screen.getByRole('banner')
    expect(await within(banner).findByRole('link', { name: 'Services' })).toBeInTheDocument()
    expect(within(banner).queryByRole('link', { name: 'Finish set-up' })).not.toBeInTheDocument()
  })

  for (const path of ['/pro/services', '/pro/services/new', '/pro/profile', '/pro/onboarding']) {
    it(`keeps customers out of ${path}`, async () => {
      startSession(authResponse({ role: 'CUSTOMER' }))
      const { router } = renderApp(path)

      await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
    })

    it(`sends anonymous visitors from ${path} to login`, async () => {
      endSession()
      const { router } = renderApp(path)

      await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
      expect(router.state.location.search).toBe(`?returnTo=${encodeURIComponent(path)}`)
    })
  }
})
