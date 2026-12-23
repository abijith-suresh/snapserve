import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '@/features/pro/api'
import { api } from '@/shared/api/client'
import { renderApp } from '@/test/render'
import { HttpResponse, http, problem, server } from '@/test/server'
import { createQueryClient, markStaleOnWrite, shouldRetry } from './query-client'

describe('query retries', () => {
  it('never retries an answer from the API, but retries failures a few times', () => {
    expect(shouldRetry(0, new ApiError(404, undefined))).toBe(false)
    expect(shouldRetry(0, new ApiError(400, undefined))).toBe(false)
    expect(shouldRetry(0, new ApiError(503, undefined))).toBe(true)
    expect(shouldRetry(0, new TypeError('Failed to fetch'))).toBe(true)
    expect(shouldRetry(3, new ApiError(503, undefined))).toBe(false)
  })

  it('shows a missing pro at once with the app’s own defaults', async () => {
    let calls = 0
    server.use(
      http.get('*/api/v1/providers/:id', () => {
        calls += 1
        return problem(404, 'There is no such pro')
      })
    )
    renderApp('/pros/7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002', { queryClient: createQueryClient() })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This pro isn’t listed' })
    ).toBeInTheDocument()
    expect(calls).toBe(1)
  })
})

describe('cached data', () => {
  it('stays fresh until a write succeeds', async () => {
    server.use(
      http.get('*/api/v1/categories', () => HttpResponse.json([])),
      http.post('*/api/v1/notifications/read-all', () => new HttpResponse(null, { status: 204 }))
    )
    const queryClient = createQueryClient()
    const stop = markStaleOnWrite(queryClient)
    queryClient.setQueryData(['anything'], 1)
    const invalidated = () => queryClient.getQueryState(['anything'])?.isInvalidated

    await api.GET('/api/v1/categories')
    expect(invalidated()).toBe(false)
    await api.POST('/api/v1/notifications/read-all')
    expect(invalidated()).toBe(true)
    stop()
  })
})
