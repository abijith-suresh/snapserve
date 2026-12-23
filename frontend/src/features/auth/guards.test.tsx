import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { restoreSession } from '@/shared/api/client'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, server } from '@/test/server'

describe('route guards', () => {
  it('waits for the session before deciding', async () => {
    renderApp('/bookings')
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session')
  })

  it('sends anonymous visitors to login, then back', async () => {
    server.use(http.post('*/api/v1/auth/login', () => HttpResponse.json(authResponse())))
    endSession()
    const { user, router } = renderApp('/bookings')

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe('?returnTo=%2Fbookings')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('heading', { name: 'Your bookings' })).toBeInTheDocument()
  })

  it('sends a signed-in account of another role to its own home', async () => {
    startSession(authResponse({ role: 'CUSTOMER' }))
    const { router } = renderApp('/pro/dashboard')

    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
  })

  it('keeps signed-in accounts out of login and sign-up', async () => {
    startSession(authResponse({ role: 'ADMIN' }))
    const { router } = renderApp('/signup')

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'))
  })

  it('restores the session on load from the refresh cookie', async () => {
    server.use(
      http.post('*/api/v1/auth/refresh', () =>
        HttpResponse.json(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
      )
    )
    renderApp('/pro/dashboard')
    await restoreSession()

    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
  })

  it('offers a retry when the session check gets no answer', async () => {
    server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.error(), { once: true }))
    const { user } = renderApp('/bookings')
    await restoreSession()

    expect(
      await screen.findByRole('heading', { name: 'We couldn’t check your session' })
    ).toBeInTheDocument()

    server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.json(authResponse())))
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('heading', { name: 'Your bookings' })).toBeInTheDocument()
  })

  it('stays signed in when logout gets no answer', async () => {
    server.use(http.post('*/api/v1/auth/logout', () => HttpResponse.error()))
    startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
    const { user, router } = renderApp('/pro/dashboard')

    const banner = screen.getByRole('banner')
    await user.click(within(banner).getByRole('button', { name: /Account menu/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }))

    expect(
      await screen.findByText('Couldn’t log out. Check your connection and try again.')
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/pro/dashboard')
  })

  it('shows the account menu and logs out', async () => {
    let loggedOut = false
    server.use(
      http.post('*/api/v1/auth/logout', () => {
        loggedOut = true
        return new HttpResponse(null, { status: 204 })
      })
    )
    startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
    const { user, router } = renderApp('/pro/dashboard')

    const banner = screen.getByRole('banner')
    expect(await within(banner).findByRole('link', { name: 'Dashboard' })).toBeInTheDocument()
    expect(within(banner).queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()

    await user.click(within(banner).getByRole('button', { name: /Account menu/ }))
    expect(await screen.findByText('asha@example.com')).toBeInTheDocument()
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Settings',
      'Log out',
    ])
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }))

    await waitFor(() => expect(loggedOut).toBe(true))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await within(banner).findByRole('link', { name: 'Become a pro' })).toBeInTheDocument()
  })
})
