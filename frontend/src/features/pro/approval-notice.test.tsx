import { focusManager } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse, HttpResponse, http, page, problem, proProfile, server } from '@/test/server'
import type { ProviderProfile } from './api'

let profile: ProviderProfile

beforeEach(() => {
  startSession(authResponse({ role: 'PROVIDER', displayName: 'Ravi Kumar' }))
  server.use(
    http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(profile)),
    http.get('*/api/v1/bookings', () => HttpResponse.json(page([]))),
    http.get('*/api/v1/bookings/counts', () =>
      HttpResponse.json({ requested: 0, upcoming: 0, awaitingCompletion: 0 })
    )
  )
})

afterEach(() => focusManager.setFocused(undefined))

const UNDER_REVIEW = 'Your profile is under review. Customers can’t see it yet.'
const sentBack = () =>
  proProfile({ approval: 'SENT_BACK', sentBackReason: 'Add a photo.', publiclyVisible: false })

describe('the review of a pro, on their dashboard', () => {
  it('says a new pro is under review, and nothing about a listing', async () => {
    profile = proProfile({ approval: 'UNDER_REVIEW', publiclyVisible: false })
    renderApp('/pro/dashboard')

    expect(await screen.findByText(UNDER_REVIEW)).toBeInTheDocument()
    expect(screen.queryByText('Not listed')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Send for review again' })).not.toBeInTheDocument()
  })

  it('says nothing once approved', async () => {
    profile = proProfile()
    renderApp('/pro/dashboard')

    expect(await screen.findByText('Listed')).toBeInTheDocument()
    expect(screen.queryByText(/under review|needs changes/)).not.toBeInTheDocument()
  })

  it('shows why they were sent back and sends them in again', async () => {
    profile = sentBack()
    server.use(
      http.post('*/api/v1/providers/me/profile/review', () => {
        profile = proProfile({ approval: 'UNDER_REVIEW', publiclyVisible: false })
        return new HttpResponse(null, { status: 204 })
      })
    )
    const { user } = renderApp('/pro/dashboard')

    expect(await screen.findByText('Add a photo.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Edit your profile' })).toHaveAttribute(
      'href',
      '/pro/profile'
    )
    await user.click(screen.getByRole('button', { name: 'Send for review again' }))

    expect(await screen.findByText(UNDER_REVIEW)).toHaveFocus()
    expect(screen.queryByText('Add a photo.')).not.toBeInTheDocument()
  })

  it('catches up when the bell hears of a decision', async () => {
    profile = proProfile({ approval: 'UNDER_REVIEW', publiclyVisible: false })
    let unread = 0
    server.use(http.get('*/api/v1/notifications/unread-count', () => HttpResponse.json({ unread })))
    const { queryClient } = renderApp('/pro/dashboard')
    expect(await screen.findByText(UNDER_REVIEW)).toBeInTheDocument()
    await screen.findByRole('button', { name: 'Notifications' })
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))

    profile = proProfile()
    unread = 1
    act(() => focusManager.setFocused(true))

    expect(await screen.findByText('Listed')).toBeInTheDocument()
    expect(screen.queryByText(UNDER_REVIEW)).not.toBeInTheDocument()
  })

  it('says why when it can’t be sent', async () => {
    profile = sentBack()
    server.use(
      http.post('*/api/v1/providers/me/profile/review', () =>
        problem(409, 'Turn on at least one service first')
      )
    )
    const { user } = renderApp('/pro/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Send for review again' }))

    expect(await screen.findByText('Turn on at least one service first')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('Add a photo.')).toBeInTheDocument())
  })
})
