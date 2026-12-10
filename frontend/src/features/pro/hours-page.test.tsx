import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, problem, server, workingHours } from '@/test/server'

function signedInPro() {
  startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
}

const NO_HOURS = () => HttpResponse.json(workingHours({ intervals: [], bookable: false }))

describe('working hours page', () => {
  it('shows the saved week with its time zone, and Save waits for a change', async () => {
    signedInPro()
    renderApp('/pro/hours')

    expect(await screen.findByRole('heading', { level: 1, name: 'Working hours' })).toBeVisible()
    expect(screen.getByText(/India Standard Time \(Asia\/Kolkata\)/)).toBeVisible()
    expect(screen.getByRole('switch', { name: 'Monday' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Sunday' })).not.toBeChecked()
    expect(screen.getByLabelText('Monday, range 1, starts at')).toHaveValue('09:00')
    expect(screen.getByRole('button', { name: 'Save hours' })).toBeDisabled()
  })

  it('edits a day, adds a second range and saves the whole week', async () => {
    let sent: { intervals: unknown[] } | undefined
    server.use(
      http.get('*/api/v1/providers/me/working-hours', () =>
        HttpResponse.json(
          workingHours({ intervals: [{ dayOfWeek: 1, start: '09:00', end: '18:00' }] })
        )
      ),
      http.put('*/api/v1/providers/me/working-hours', async ({ request }) => {
        sent = (await request.json()) as { intervals: unknown[] }
        return HttpResponse.json(workingHours())
      })
    )
    signedInPro()
    const { user } = renderApp('/pro/hours')

    await user.selectOptions(await screen.findByLabelText('Monday, range 1, ends at'), '13:00')
    await user.click(screen.getByRole('button', { name: 'Add hours on Monday' }))
    expect(screen.getByLabelText('Monday, range 2, starts at')).toHaveValue('13:00')
    await user.selectOptions(screen.getByLabelText('Monday, range 2, starts at'), '14:00')
    await user.click(screen.getByRole('switch', { name: 'Wednesday' }))
    await user.click(screen.getByRole('button', { name: 'Save hours' }))

    expect(await screen.findByText('Working hours saved')).toBeVisible()
    expect(sent).toEqual({
      intervals: [
        { dayOfWeek: 1, start: '09:00', end: '13:00' },
        { dayOfWeek: 1, start: '14:00', end: '15:00' },
        { dayOfWeek: 3, start: '09:00', end: '18:00' },
      ],
    })
  })

  it('pushes the end along when the start moves past it', async () => {
    signedInPro()
    const { user } = renderApp('/pro/hours')

    await user.selectOptions(await screen.findByLabelText('Monday, range 1, starts at'), '19:00')

    expect(screen.getByLabelText('Monday, range 1, ends at')).toHaveValue('20:00')
  })

  it('flags overlapping ranges on the row, without calling the API', async () => {
    let called = false
    server.use(
      http.put('*/api/v1/providers/me/working-hours', () => {
        called = true
        return HttpResponse.json(workingHours())
      })
    )
    signedInPro()
    const { user } = renderApp('/pro/hours')

    await user.click(await screen.findByRole('button', { name: 'Add hours on Monday' }))
    await user.selectOptions(screen.getByLabelText('Monday, range 2, starts at'), '17:00')
    await user.click(screen.getByRole('button', { name: 'Save hours' }))

    const end = await screen.findByLabelText('Monday, range 2, ends at')
    await waitFor(() =>
      expect(end).toHaveAccessibleDescription('This overlaps another range on this day')
    )
    expect(end).toBeInvalid()
    expect(called).toBe(false)
  })

  it('puts the API’s per-range errors on the matching row', async () => {
    server.use(
      http.put('*/api/v1/providers/me/working-hours', () =>
        problem(400, 'Request validation failed', {
          'intervals[1]': 'This overlaps another range on the same day',
        })
      )
    )
    signedInPro()
    const { user } = renderApp('/pro/hours')

    await user.click(await screen.findByRole('switch', { name: 'Sunday' }))
    await user.click(screen.getByRole('button', { name: 'Save hours' }))

    // intervals[1] is Tuesday in the request: Mon, Tue, ... Sat, Sun.
    const tuesday = await screen.findByLabelText('Tuesday, range 1, ends at')
    await waitFor(() =>
      expect(tuesday).toHaveAccessibleDescription('This overlaps another range on the same day')
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Some of your hours need fixing')
  })

  it('warns when no day is switched on', async () => {
    server.use(http.get('*/api/v1/providers/me/working-hours', NO_HOURS))
    signedInPro()
    renderApp('/pro/hours')

    expect(
      await screen.findByText(/Customers can’t book you until you add some hours/)
    ).toBeVisible()
  })

  it('removes a second range but never the only one', async () => {
    signedInPro()
    const { user } = renderApp('/pro/hours')

    const monday = (await screen.findByRole('switch', { name: 'Monday' })).closest('li')
    if (!monday) throw new Error('no Monday card')
    expect(within(monday).queryByRole('button', { name: /^Remove/ })).toBeNull()
    await user.click(within(monday).getByRole('button', { name: 'Add hours on Monday' }))
    await user.click(within(monday).getByRole('button', { name: 'Remove monday, range 2' }))
    expect(screen.queryByLabelText('Monday, range 2, starts at')).toBeNull()
  })

  it('tells the dashboard when a listed pro has no hours', async () => {
    server.use(http.get('*/api/v1/providers/me/working-hours', NO_HOURS))
    signedInPro()
    renderApp('/pro/dashboard')

    expect(await screen.findByText('Can’t be booked')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Set your hours' })).toHaveAttribute(
      'href',
      '/pro/hours'
    )
  })

  it('shows the week on the dashboard when hours are set', async () => {
    signedInPro()
    renderApp('/pro/dashboard')

    expect(await screen.findByText('Mon to Sat, 9:00 am to 6:00 pm')).toBeVisible()
    expect(screen.getByText('Listed')).toBeVisible()
  })
})
