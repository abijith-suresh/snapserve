import { describe, expect, it } from 'vitest'
import { authResponse, HttpResponse, http, problem, server } from '@/test/server'
import { api } from './client'
import { getAccessToken, getSession, startSession } from './session'

describe('api client', () => {
  it('sends the in-memory access token', async () => {
    let auth: string | null = null
    server.use(
      http.get('*/api/v1/me', ({ request }) => {
        auth = request.headers.get('Authorization')
        return HttpResponse.json(authResponse().account)
      })
    )
    startSession(authResponse({}, 'token-a'))

    await api.GET('/api/v1/me')

    expect(auth).toBe('Bearer token-a')
  })

  it('refreshes once for concurrent 401s, then retries with the new token', async () => {
    let refreshes = 0
    server.use(
      http.post('*/api/v1/auth/refresh', async () => {
        refreshes++
        await new Promise((resolve) => setTimeout(resolve, 10))
        return HttpResponse.json(authResponse({}, 'token-b'))
      }),
      http.get('*/api/v1/me', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer token-b'
          ? HttpResponse.json(authResponse().account)
          : problem(401, 'Authentication is required')
      )
    )
    startSession(authResponse({}, 'token-a'))

    const results = await Promise.all([api.GET('/api/v1/me'), api.GET('/api/v1/me')])

    expect(refreshes).toBe(1)
    expect(results.map((result) => result.response.status)).toEqual([200, 200])
    expect(getAccessToken()).toBe('token-b')
  })

  it('ends the session when the refresh fails', async () => {
    server.use(http.get('*/api/v1/me', () => problem(401, 'Authentication is required')))
    startSession(authResponse({}, 'token-a'))

    const { response } = await api.GET('/api/v1/me')

    expect(response.status).toBe(401)
    expect(getSession()).toEqual({ status: 'anonymous', reason: 'expired' })
    expect(getAccessToken()).toBeNull()
  })

  it('never retries auth endpoints', async () => {
    let refreshes = 0
    server.use(
      http.post('*/api/v1/auth/refresh', () => {
        refreshes++
        return problem(401, 'Your session has ended. Log in again.')
      }),
      http.post('*/api/v1/auth/login', () => problem(401, 'Email or password is incorrect'))
    )
    startSession(authResponse())

    const { error } = await api.POST('/api/v1/auth/login', {
      body: { email: 'a@example.com', password: 'wrong password' },
    })

    expect(error?.detail).toBe('Email or password is incorrect')
    expect(refreshes).toBe(0)
  })
})
