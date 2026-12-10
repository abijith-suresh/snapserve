import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { endSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, problem, server } from '@/test/server'

async function fillIn(user: ReturnType<typeof renderApp>['user']) {
  await user.type(await screen.findByLabelText('Your name'), 'Asha Rao')
  await user.type(screen.getByLabelText('Email'), 'asha@example.com')
  await user.type(screen.getByLabelText('Password'), 'correct horse battery')
}

describe('SignupPage', () => {
  it('defaults to customer and creates a customer account', async () => {
    let sent: unknown
    server.use(
      http.post('*/api/v1/auth/register', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(authResponse(), { status: 201 })
      })
    )
    endSession()
    const { user, router } = renderApp('/signup')

    expect(await screen.findByRole('radio', { name: /I need work done/ })).toBeChecked()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/bookings'))
    expect(sent).toEqual({
      role: 'CUSTOMER',
      displayName: 'Asha Rao',
      email: 'asha@example.com',
      password: 'correct horse battery',
    })
  })

  it('preselects pro from the Become a pro link', async () => {
    server.use(
      http.post('*/api/v1/auth/register', () =>
        HttpResponse.json(authResponse({ role: 'PROVIDER' }), { status: 201 })
      )
    )
    endSession()
    const { user, router } = renderApp('/become-a-pro')

    expect(await screen.findByRole('radio', { name: /I’m a pro/ })).toBeChecked()
    await fillIn(user)
    await user.click(screen.getByRole('button', { name: 'Create pro account' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/pro/dashboard'))
  })

  it('lets the person switch role', async () => {
    endSession()
    const { user } = renderApp('/signup?as=pro')

    const customer = await screen.findByRole('radio', { name: /I need work done/ })
    expect(customer).not.toBeChecked()
    await user.click(customer)
    expect(customer).toBeChecked()
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument()
  })

  it('puts a taken email on the email field', async () => {
    server.use(
      http.post('*/api/v1/auth/register', () =>
        problem(409, 'An account with this email already exists', {
          email: 'An account with this email already exists',
        })
      )
    )
    endSession()
    const { user } = renderApp('/signup')

    await fillIn(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    const email = screen.getByLabelText('Email')
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'))
    expect(email).toHaveAccessibleDescription('An account with this email already exists')
    expect(email).toHaveFocus()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('checks the password policy before sending', async () => {
    endSession()
    const { user } = renderApp('/signup')

    await user.type(await screen.findByLabelText('Your name'), 'Asha')
    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'Enter a valid email address'
    )
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      /Use at least 10 characters/
    )
  })

  it('shows a password while asked to', async () => {
    endSession()
    const { user } = renderApp('/signup')

    const password = await screen.findByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(password).toHaveAttribute('type', 'text')
  })
})
