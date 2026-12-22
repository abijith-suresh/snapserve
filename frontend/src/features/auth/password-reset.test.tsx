import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { endSession, getSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, problem, server } from '@/test/server'

const NEW_PASSWORD = 'a brand new passphrase'

async function fillNewPassword(
  user: ReturnType<typeof renderApp>['user'],
  password = NEW_PASSWORD,
  again = password
) {
  await user.type(await screen.findByLabelText('New password'), password)
  await user.type(screen.getByLabelText('New password again'), again)
  await user.click(screen.getByRole('button', { name: 'Save new password' }))
}

describe('forgot password', () => {
  it('is reached from login and answers neutrally', async () => {
    let body: unknown
    server.use(
      http.post('*/api/v1/auth/forgot-password', async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 202 })
      })
    )
    endSession()
    const { user } = renderApp('/login')

    await user.click(await screen.findByRole('link', { name: 'Forgot password?' }))
    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))

    const heading = await screen.findByRole('heading', { name: 'Check your email' })
    expect(heading).toHaveFocus()
    expect(screen.getByText(/If there’s an account for/)).toHaveTextContent('asha@example.com')
    expect(body).toEqual({ email: 'asha@example.com' })

    await user.click(screen.getByRole('button', { name: 'Use a different email' }))
    expect(screen.getByLabelText('Email')).toHaveValue('')
  })

  it('validates the address before calling the API', async () => {
    endSession()
    const { user } = renderApp('/forgot-password')

    await user.type(await screen.findByLabelText('Email'), 'asha')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'Enter a valid email address'
    )
  })

  it('tells the person how long to wait when throttled', async () => {
    server.use(
      http.post('*/api/v1/auth/forgot-password', () =>
        HttpResponse.json(
          { status: 429, detail: 'Too many reset requests. Try again later.' },
          { status: 429, headers: { 'Retry-After': '900' } }
        )
      )
    )
    endSession()
    const { user } = renderApp('/forgot-password')

    await user.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 15 minutes.')
  })
})

describe('reset password', () => {
  it('takes the token from the fragment, clears the address bar and ends at login', async () => {
    let body: unknown
    server.use(
      http.post('*/api/v1/auth/reset-password', async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
      http.post('*/api/v1/auth/logout', () => new HttpResponse(null, { status: 204 }))
    )
    endSession()
    const { user, router } = renderApp('/reset-password#token=secret-token')

    await screen.findByRole('heading', { name: 'Choose a new password' })
    await waitFor(() => expect(router.state.location.hash).toBe(''))
    await fillNewPassword(user)

    expect(await screen.findByRole('status')).toHaveTextContent('Your password is changed')
    expect(router.state.location.pathname).toBe('/login')
    expect(body).toEqual({ token: 'secret-token', newPassword: NEW_PASSWORD })
  })

  it('signs this browser out when it had a session', async () => {
    let loggedOut = false
    server.use(
      http.post('*/api/v1/auth/reset-password', () => new HttpResponse(null, { status: 204 })),
      http.post('*/api/v1/auth/logout', () => {
        loggedOut = true
        return new HttpResponse(null, { status: 204 })
      })
    )
    startSession(authResponse())
    const { user } = renderApp('/reset-password#token=secret-token')

    await fillNewPassword(user)

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(loggedOut).toBe(true)
    expect(getSession().status).toBe('anonymous')
  })

  it('still confirms, signed out here, when the server can’t be told to log out', async () => {
    server.use(
      http.post('*/api/v1/auth/reset-password', () => new HttpResponse(null, { status: 204 })),
      http.post('*/api/v1/auth/logout', () => HttpResponse.error())
    )
    startSession(authResponse())
    const { user, router } = renderApp('/reset-password#token=secret-token')

    await fillNewPassword(user)

    expect(await screen.findByRole('status')).toHaveTextContent('Your password is changed')
    expect(router.state.location.pathname).toBe('/login')
    expect(getSession().status).toBe('anonymous')
  })

  it('checks the password before calling the API', async () => {
    endSession()
    const { user } = renderApp('/reset-password#token=secret-token')

    await fillNewPassword(user, 'too short', 'different')

    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      /Use at least 10 characters/
    )
    expect(screen.getByLabelText('New password again')).toHaveAccessibleDescription(
      'The two passwords don’t match'
    )
  })

  it('offers a new link when this one has expired or been used', async () => {
    server.use(
      http.post('*/api/v1/auth/reset-password', () =>
        problem(410, 'This reset link is invalid or has expired. Ask for a new one.')
      )
    )
    endSession()
    const { user, router } = renderApp('/reset-password#token=old-token')

    await fillNewPassword(user)

    expect(await screen.findByRole('heading', { name: 'This link no longer works' })).toHaveFocus()
    await user.click(screen.getByRole('link', { name: 'Ask for a new link' }))
    expect(router.state.location.pathname).toBe('/forgot-password')
  })

  it('explains a missing token', async () => {
    endSession()
    renderApp('/reset-password')

    expect(
      await screen.findByRole('heading', { name: 'Open the link from your email' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ask for a new link' })).toBeInTheDocument()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
  })

  it('keeps the form and the token after a network failure', async () => {
    server.use(http.post('*/api/v1/auth/reset-password', () => HttpResponse.error()))
    endSession()
    const { user } = renderApp('/reset-password#token=secret-token')

    await fillNewPassword(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('couldn’t be reached')
    expect(screen.getByLabelText('New password')).toHaveValue(NEW_PASSWORD)
  })
})
