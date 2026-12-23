import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { endSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, problem, server } from '@/test/server'

function anonymous() {
  endSession()
}

describe('LoginPage', () => {
  it('validates before calling the API, with errors tied to their fields', async () => {
    let called = false
    server.use(
      http.post('*/api/v1/auth/login', () => {
        called = true
        return HttpResponse.json(authResponse())
      })
    )
    anonymous()
    const { user } = renderApp('/login')

    await user.click(await screen.findByRole('button', { name: 'Log in' }))

    const email = screen.getByLabelText('Email')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter your email address')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password')
    expect(email).toHaveFocus()
    expect(called).toBe(false)
  })

  it('shows one message for a wrong email or password', async () => {
    server.use(
      http.post('*/api/v1/auth/login', () => problem(401, 'Email or password is incorrect'))
    )
    anonymous()
    const { user } = renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'not my password')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect')
    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-invalid')
  })

  it('tells the person how long to wait when throttled', async () => {
    server.use(
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json(
          { status: 429, detail: 'Too many failed login attempts. Try again later.' },
          {
            status: 429,
            headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '840' },
          }
        )
      )
    )
    anonymous()
    const { user } = renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts. Try again in 14 minutes.'
    )
  })

  it('disables the button while logging in', async () => {
    let release = (): void => undefined
    server.use(
      http.post('*/api/v1/auth/login', async () => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return HttpResponse.json(authResponse())
      })
    )
    anonymous()
    const { user } = renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('button', { name: 'Logging in…' })).toBeDisabled()
    release()
    expect(await screen.findByRole('heading', { name: 'Your bookings' })).toBeInTheDocument()
  })

  it('sends each role to its own home', async () => {
    for (const [role, heading] of [
      ['PROVIDER', 'Dashboard'],
      ['ADMIN', 'Overview'],
    ] as const) {
      server.use(http.post('*/api/v1/auth/login', () => HttpResponse.json(authResponse({ role }))))
      anonymous()
      const { user, router } = renderApp('/login')

      await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
      await user.type(screen.getByLabelText('Password'), 'correct horse battery')
      await user.click(screen.getByRole('button', { name: 'Log in' }))

      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe(role === 'ADMIN' ? '/admin' : '/pro/dashboard')
      router.dispose()
      document.body.innerHTML = ''
    }
  })

  it('returns to the page that asked for login', async () => {
    server.use(
      http.post('*/api/v1/auth/login', () => HttpResponse.json(authResponse({ role: 'PROVIDER' })))
    )
    anonymous()
    const { user, router } = renderApp('/login?returnTo=%2Fsettings%2Fprofile')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/profile'))
  })

  it('ignores an off-site returnTo', async () => {
    server.use(http.post('*/api/v1/auth/login', () => HttpResponse.json(authResponse())))
    anonymous()
    const { user, router } = renderApp('/login?returnTo=%2F%2Fevil.example')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
  })

  it('explains a network failure', async () => {
    server.use(http.post('*/api/v1/auth/login', () => HttpResponse.error()))
    anonymous()
    const { user } = renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t be reached')
  })
})
