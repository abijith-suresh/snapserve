import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, newProProfile, offering, server } from '@/test/server'

type Role = 'CUSTOMER' | 'PROVIDER' | 'ADMIN'

function signedIn(role: Role) {
  startSession(authResponse({ role }))
}

/** jsdom matches no media query, which is a phone. This makes it a desktop, or a dark device. */
function deviceMatching(...queries: string[]) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: queries.includes(query),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList
  )
}
const DESKTOP = '(min-width: 48rem)'
const DARK = '(prefers-color-scheme: dark)'

function savedAddress() {
  server.use(
    http.get('*/api/v1/me/address', () =>
      HttpResponse.json({
        line1: '12, 1st Main Road',
        city: 'Chennai',
        postalCode: '600001',
      })
    )
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.classList.remove('dark')
})

/** The sidebar's links, in order, once a pro's profile has said which there are. */
async function sectionLinks() {
  const nav = await screen.findByRole('navigation', { name: 'Settings' })
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent)
}

describe('sections by role', () => {
  for (const [role, first, sections] of [
    [
      'PROVIDER',
      '/settings/profile',
      ['Profile', 'Services', 'Working hours', 'Details', 'Password', 'Preferences'],
    ],
    ['CUSTOMER', '/settings/details', ['Details', 'Address', 'Password', 'Preferences']],
    ['ADMIN', '/settings/details', ['Details', 'Password', 'Preferences']],
  ] as const) {
    it(`opens the first of a ${role.toLowerCase()}’s sections on a desktop`, async () => {
      deviceMatching(DESKTOP)
      signedIn(role)
      const { router } = renderApp('/settings')

      await waitFor(() => expect(router.state.location.pathname).toBe(first))
      await waitFor(async () => expect(await sectionLinks()).toEqual(sections))
    })
  }

  it('keeps each role out of the others’ sections', async () => {
    for (const [role, path, home] of [
      ['CUSTOMER', '/settings/services', '/bookings'],
      ['ADMIN', '/settings/address', '/admin'],
      ['ADMIN', '/settings/hours', '/admin'],
      ['PROVIDER', '/settings/address', '/pro/dashboard'],
    ] as const) {
      signedIn(role)
      const { router } = renderApp(path)
      await waitFor(() => expect(router.state.location.pathname).toBe(home))
      router.dispose()
      document.body.innerHTML = ''
    }
  })

  it('offers a pro in set-up only their account sections', async () => {
    deviceMatching(DESKTOP)
    server.use(http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(newProProfile())))
    signedIn('PROVIDER')
    const { router } = renderApp('/settings')

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/details'))
    expect(await sectionLinks()).toEqual(['Details', 'Password', 'Preferences'])
  })
})

describe('on a phone', () => {
  it('lists the sections, and each leads back to the list', async () => {
    signedIn('CUSTOMER')
    savedAddress()
    const { user, router } = renderApp('/settings')

    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    const list = screen.getByRole('navigation', { name: 'Settings' })
    await user.click(within(list).getByRole('link', { name: 'Address' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Address' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Settings' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Settings' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))
  })

  it('leads from a service back to the services only', async () => {
    signedIn('PROVIDER')
    renderApp(`/settings/services/${offering().id}`)

    await screen.findByLabelText('Service title')
    expect(screen.getByRole('link', { name: 'Services' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument()
  })

  it('has Settings and Log out in the menu, and no theme control', async () => {
    signedIn('PROVIDER')
    const { user, router } = renderApp('/pro/dashboard')
    expect(screen.queryByRole('button', { name: /theme/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const menu = await screen.findByRole('dialog')
    expect(await within(menu).findByRole('link', { name: 'Reviews' })).toBeInTheDocument()
    expect(within(menu).getByRole('button', { name: 'Log out' })).toBeInTheDocument()
    await user.click(within(menu).getByRole('link', { name: 'Settings' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'))
  })
})

describe('old addresses', () => {
  for (const [role, from, to] of [
    ['CUSTOMER', '/account', '/settings/details'],
    ['PROVIDER', '/pro/profile', '/settings/profile'],
    ['PROVIDER', '/pro/services', '/settings/services'],
    ['PROVIDER', '/pro/services/new', '/settings/services/new'],
    ['PROVIDER', `/pro/services/${offering().id}`, `/settings/services/${offering().id}`],
    ['PROVIDER', '/pro/hours', '/settings/hours'],
  ] as const) {
    it(`sends ${from} to ${to}`, async () => {
      signedIn(role)
      const { router } = renderApp(from)

      await waitFor(() => expect(router.state.location.pathname).toBe(to))
    })
  }
})

describe('the root address', () => {
  for (const [role, home] of [
    ['CUSTOMER', '/bookings'],
    ['PROVIDER', '/pro/dashboard'],
    ['ADMIN', '/admin'],
  ] as const) {
    it(`takes a ${role.toLowerCase()} home, from the address and from the logo`, async () => {
      signedIn(role)
      const { user, router } = renderApp('/')
      await waitFor(() => expect(router.state.location.pathname).toBe(home))

      await router.navigate('/settings/password')
      // The header's logo comes first; the console and footer repeat neither it nor its link.
      const [header] = screen.getAllByRole('banner')
      if (!header) throw new Error('no header')
      await user.click(within(header).getByRole('link', { name: 'SnapServe' }))
      await waitFor(() => expect(router.state.location.pathname).toBe(home))
    })
  }

  it('takes a pro in set-up to it', async () => {
    server.use(http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(newProProfile())))
    signedIn('PROVIDER')
    const { router } = renderApp('/')

    await waitFor(() => expect(router.state.location.pathname).toBe('/pro/onboarding'))
  })

  const marketing = () =>
    screen.queryByRole('heading', { level: 1, name: 'The right pro for the job at home' })

  it('shows a visitor the marketing page without waiting for the session check', () => {
    renderApp('/')

    expect(marketing()).toBeInTheDocument()
  })

  it('holds it back from someone who was signed in here', async () => {
    localStorage.setItem('snapserve-signed-in', '1')
    const { router } = renderApp('/')

    expect(marketing()).not.toBeInTheDocument()
    startSession(authResponse())
    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
  })

  it('shows it once that session turns out to be over', async () => {
    localStorage.setItem('snapserve-signed-in', '1')
    renderApp('/')

    endSession()

    await waitFor(() => expect(marketing()).toBeInTheDocument())
  })
})

describe('unsaved changes', () => {
  it('asks before a section with edits is left, and keeps them', async () => {
    deviceMatching(DESKTOP)
    savedAddress()
    signedIn('CUSTOMER')
    const { user, router } = renderApp('/settings/address')

    const street = await screen.findByLabelText('House or flat, and street')
    await user.type(street, ', Flat 2')
    await user.click(screen.getByRole('link', { name: 'Password' }))

    const dialog = await screen.findByRole('dialog', { name: 'Discard your changes?' })
    await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
    expect(router.state.location.pathname).toBe('/settings/address')
    expect(street).toHaveValue('12, 1st Main Road, Flat 2')

    await user.click(screen.getByRole('link', { name: 'Password' }))
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/password'))
  })

  it('doesn’t ask once they are saved', async () => {
    deviceMatching(DESKTOP)
    savedAddress()
    let sent: unknown
    server.use(
      http.put('*/api/v1/me/address', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json({
          line1: '4 Lake View',
          city: 'Kochi',
          postalCode: '682001',
        })
      })
    )
    signedIn('CUSTOMER')
    const { user, router } = renderApp('/settings/address')

    const street = await screen.findByLabelText('House or flat, and street')
    expect(screen.getByLabelText('City')).toHaveValue('chennai')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await user.clear(street)
    await user.type(street, '4 Lake View')
    await user.selectOptions(screen.getByLabelText('City'), 'kochi')
    await user.clear(screen.getByLabelText('PIN code'))
    await user.type(screen.getByLabelText('PIN code'), '682001')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Address saved')).toBeInTheDocument()
    expect(sent).toEqual({ line1: '4 Lake View', citySlug: 'kochi', postalCode: '682001' })
    await user.click(screen.getByRole('link', { name: 'Password' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/password'))
  })

  it('guards the service editor until the service is saved', async () => {
    server.use(
      http.patch('*/api/v1/providers/me/offerings/:id', () => HttpResponse.json(offering()))
    )
    signedIn('PROVIDER')
    const { user, router } = renderApp(`/settings/services/${offering().id}`)

    await user.type(await screen.findByLabelText('Service title'), ' today')
    await user.click(screen.getByRole('link', { name: 'Cancel' }))
    await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/services'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('guards working hours', async () => {
    signedIn('PROVIDER')
    const { user } = renderApp('/settings/hours')

    await user.click(await screen.findByRole('switch', { name: 'Sunday' }))
    await user.click(screen.getByRole('link', { name: 'Settings' }))

    expect(await screen.findByRole('dialog', { name: 'Discard your changes?' })).toBeInTheDocument()
  })

  it('doesn’t hold back logging out', async () => {
    server.use(http.post('*/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 })))
    signedIn('CUSTOMER')
    const { user, router } = renderApp('/settings/password')

    await user.type(await screen.findByLabelText('Current password'), 'half typed')
    await user.click(screen.getByRole('button', { name: /Account menu/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
  })
})

describe('theme preference', () => {
  it('applies the chosen theme and keeps it on this device', async () => {
    signedIn('CUSTOMER')
    const { user } = renderApp('/settings/preferences')

    expect(await screen.findByRole('radio', { name: 'Device' })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: 'Dark' }))

    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('snapserve-theme')).toBe('dark')
  })

  it('starts from the saved choice, over the device’s', async () => {
    deviceMatching(DARK)
    localStorage.setItem('snapserve-theme', 'light')
    signedIn('CUSTOMER')
    const { user } = renderApp('/settings/preferences')

    expect(await screen.findByRole('radio', { name: 'Light' })).toBeChecked()
    expect(document.documentElement).not.toHaveClass('dark')

    await user.click(screen.getByRole('radio', { name: 'Device' }))
    expect(document.documentElement).toHaveClass('dark')
  })
})
