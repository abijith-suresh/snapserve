import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import {
  authResponse,
  CITIES,
  HttpResponse,
  http,
  newProProfile,
  offering,
  problem,
  proProfile,
  server,
  workingHours,
} from '@/test/server'

type User = ReturnType<typeof renderApp>['user']

const BENGALURU = CITIES[0]?.id
const KOCHI = CITIES[2]?.id

function signedInNewPro() {
  server.use(http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(newProProfile())))
  startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
}

async function fillBasics(user: User) {
  await user.type(await screen.findByLabelText('Headline'), 'Licensed plumber')
  await user.type(screen.getByLabelText('About your work'), 'Ten years of fixing leaks.')
  await user.type(screen.getByLabelText('Phone'), '+91 98765 43210')
  await user.type(screen.getByLabelText('Years of experience'), '10')
}

describe('pro onboarding', () => {
  it('is where a new pro lands after signing up', async () => {
    server.use(
      http.post('*/api/v1/auth/register', () =>
        HttpResponse.json(authResponse({ role: 'PROVIDER' }), { status: 201 })
      ),
      http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(newProProfile()))
    )
    endSession()
    const { user, router } = renderApp('/become-a-pro')

    await user.type(await screen.findByLabelText('Your name'), 'Ravi Kumar')
    await user.type(screen.getByLabelText('Email'), 'ravi@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Create pro account' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tell customers who you are' })
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/pro/onboarding')
    expect(screen.getByLabelText('Your name')).toHaveValue('Ravi Kumar')
  })

  it('won’t move on until the required profile fields are filled in', async () => {
    signedInNewPro()
    const { user } = renderApp('/pro/onboarding')

    await user.click(await screen.findByRole('button', { name: 'Continue' }))

    expect(screen.getByLabelText('Headline')).toHaveAccessibleDescription(/Add a headline/)
    expect(screen.getByLabelText('About your work')).toHaveAccessibleDescription(
      /Tell customers about your work/
    )
    expect(screen.getByLabelText('Phone')).toHaveAccessibleDescription(/Enter a phone number/)
    expect(screen.getByLabelText('Headline')).toHaveFocus()

    await user.type(screen.getByLabelText('Phone'), 'call me')
    await user.type(screen.getByLabelText('Years of experience'), '99')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByLabelText('Phone')).toHaveAccessibleDescription(/Enter a valid phone number/)
    expect(screen.getByLabelText('Years of experience')).toHaveAccessibleDescription(
      /Enter a number from 0 to 80/
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Tell customers who you are'
    )
  })

  it('needs at least one city, then saves the profile with the cities', async () => {
    let sent: unknown
    server.use(
      http.put('*/api/v1/providers/me/profile', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(
          proProfile({
            cities: [CITIES[0], CITIES[2]].filter((city) => city !== undefined),
            onboarding: { profileComplete: true, hasActiveOffering: false, complete: false },
            publiclyVisible: false,
          })
        )
      })
    )
    signedInNewPro()
    const { user } = renderApp('/pro/onboarding')

    await fillBasics(user)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Where do you work?' })
    ).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Save and continue' }))
    expect(await screen.findByText('Choose at least one city')).toBeInTheDocument()
    expect(sent).toBeUndefined()

    await user.click(screen.getByRole('checkbox', { name: /Kochi/ }))
    await user.click(screen.getByRole('checkbox', { name: /Bengaluru/ }))
    await user.click(screen.getByRole('button', { name: 'Save and continue' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'When do you work?' })
    ).toBeInTheDocument()
    expect(sent).toEqual({
      displayName: 'Ravi Kumar',
      headline: 'Licensed plumber',
      bio: 'Ten years of fixing leaks.',
      phone: '+91 98765 43210',
      yearsExperience: 10,
      // In the catalog's order, whatever order they were picked in.
      cityIds: [BENGALURU, KOCHI],
    })
  })

  it('takes the pro back to a profile field the API turned down', async () => {
    server.use(
      http.put('*/api/v1/providers/me/profile', () =>
        problem(400, 'Request validation failed', { phone: 'Enter a valid phone number' })
      )
    )
    signedInNewPro()
    const { user } = renderApp('/pro/onboarding')

    await fillBasics(user)
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('checkbox', { name: /Chennai/ }))
    await user.click(screen.getByRole('button', { name: 'Save and continue' }))

    const phone = await screen.findByLabelText('Phone')
    await waitFor(() => expect(phone).toHaveAccessibleDescription(/Enter a valid phone number/))
    expect(phone).toHaveValue('+91 98765 43210')
  })

  it('finishes with a first service and goes to the dashboard', async () => {
    let sent: unknown
    server.use(
      http.get(
        '*/api/v1/providers/me/profile',
        () =>
          HttpResponse.json(
            proProfile({
              onboarding: { profileComplete: true, hasActiveOffering: false, complete: false },
              publiclyVisible: false,
            })
          ),
        { once: true }
      ),
      http.get('*/api/v1/providers/me/working-hours', () =>
        HttpResponse.json(workingHours({ intervals: [], bookable: false }))
      ),
      http.post('*/api/v1/providers/me/offerings', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(offering(), { status: 201 })
      })
    )
    startSession(authResponse({ role: 'PROVIDER' }))
    const { user, router } = renderApp('/pro/onboarding')

    // The profile was saved on an earlier visit, so set-up resumes at the hours.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'When do you work?' })
    ).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Save and continue' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Add your first service' })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save and finish' }))
    expect(screen.getByRole('group', { name: 'Category' })).toHaveAccessibleDescription(
      'Choose a category'
    )
    expect(screen.getByLabelText('Service title')).toHaveAccessibleDescription(
      /Give the service a title/
    )
    expect(screen.getByLabelText('Price')).toHaveAccessibleDescription(/Enter a price/)

    await user.click(screen.getByRole('radio', { name: 'Plumbing' }))
    await user.type(screen.getByLabelText('Service title'), 'Fix a leaking tap')
    await user.type(screen.getByLabelText('Price'), '1,499')
    await user.selectOptions(screen.getByLabelText('How long it takes'), '90')
    await user.click(screen.getByRole('button', { name: 'Save and finish' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/pro/dashboard'))
    expect(
      await screen.findByText('Sent for review. We’ll tell you once you’re approved.')
    ).toBeVisible()
    expect(sent).toEqual({
      categoryId: '10000000-0000-4000-8000-000000000001',
      title: 'Fix a leaking tap',
      description: '',
      pricingType: 'FIXED',
      price: 1499,
      durationMinutes: 90,
    })
  })

  it('suggests Monday to Saturday hours and saves them before the first service', async () => {
    let sent: unknown
    server.use(
      http.get(
        '*/api/v1/providers/me/profile',
        () =>
          HttpResponse.json(
            proProfile({
              onboarding: { profileComplete: true, hasActiveOffering: false, complete: false },
              publiclyVisible: false,
            })
          ),
        { once: true }
      ),
      http.get('*/api/v1/providers/me/working-hours', () =>
        HttpResponse.json(workingHours({ intervals: [], bookable: false }))
      ),
      http.put('*/api/v1/providers/me/working-hours', async ({ request }) => {
        sent = await request.json()
        return HttpResponse.json(workingHours())
      })
    )
    startSession(authResponse({ role: 'PROVIDER' }))
    const { user } = renderApp('/pro/onboarding')

    const sunday = await screen.findByRole('switch', { name: 'Sunday' })
    expect(sunday).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('switch', { name: 'Monday' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Monday, range 1, starts at')).toHaveValue('09:00')
    expect(screen.getByLabelText('Saturday, range 1, ends at')).toHaveValue('18:00')

    await user.click(screen.getByRole('button', { name: 'Save and continue' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Add your first service' })
    ).toBeInTheDocument()
    expect(sent).toEqual({
      intervals: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        start: '09:00',
        end: '18:00',
      })),
    })
  })

  it('resumes at the first service when hours were already saved', async () => {
    server.use(
      http.get(
        '*/api/v1/providers/me/profile',
        () =>
          HttpResponse.json(
            proProfile({
              onboarding: { profileComplete: true, hasActiveOffering: false, complete: false },
              publiclyVisible: false,
            })
          ),
        { once: true }
      )
    )
    startSession(authResponse({ role: 'PROVIDER' }))
    renderApp('/pro/onboarding')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Add your first service' })
    ).toBeInTheDocument()
  })

  it('resumes at the hours when the saved hours can’t be loaded', async () => {
    server.use(
      http.get(
        '*/api/v1/providers/me/profile',
        () =>
          HttpResponse.json(
            proProfile({
              onboarding: { profileComplete: true, hasActiveOffering: false, complete: false },
              publiclyVisible: false,
            })
          ),
        { once: true }
      ),
      http.get('*/api/v1/providers/me/working-hours', () => problem(500, 'Server error'), {
        once: true,
      })
    )
    startSession(authResponse({ role: 'PROVIDER' }))
    renderApp('/pro/onboarding')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'When do you work?' })
    ).toBeInTheDocument()
  })

  it('sends a pro who hasn’t finished from the dashboard to set-up', async () => {
    signedInNewPro()
    const { router } = renderApp('/pro/dashboard')

    await waitFor(() => expect(router.state.location.pathname).toBe('/pro/onboarding'))
  })

  it('sends a pro who already finished to the dashboard', async () => {
    startSession(authResponse({ role: 'PROVIDER' }))
    const { router } = renderApp('/pro/onboarding')

    await waitFor(() => expect(router.state.location.pathname).toBe('/pro/dashboard'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Hi Ravi Kumar' })).toBeVisible()
  })
})
