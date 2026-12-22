import { describe, expect, it } from 'vitest'
import { authResponse, HttpResponse, http, problem, server } from '@/test/server'
import { ApiUnavailableError, api, logout, refreshSession, restoreSession } from './client'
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

  it('doesn’t replay a call as another account that signed in meanwhile', async () => {
    let calls = 0
    server.use(
      http.post('*/api/v1/auth/refresh', () =>
        HttpResponse.json(authResponse({ id: 'someone-else' }, 'token-b'))
      ),
      http.get('*/api/v1/me', () => {
        calls++
        return problem(401, 'Authentication is required')
      })
    )
    startSession(authResponse({}, 'token-a'))

    const { response } = await api.GET('/api/v1/me')

    expect(response.status).toBe(401)
    expect(calls).toBe(1)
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

  it('refreshes without the expired token after a 401, then retries the call', async () => {
    const refreshAuth: (string | null)[] = []
    const meAuth: (string | null)[] = []
    server.use(
      http.post('*/api/v1/auth/refresh', ({ request }) => {
        refreshAuth.push(request.headers.get('Authorization'))
        return HttpResponse.json(authResponse({}, 'fresh-token'))
      }),
      http.get('*/api/v1/me', ({ request }) => {
        const auth = request.headers.get('Authorization')
        meAuth.push(auth)
        return auth === 'Bearer fresh-token'
          ? HttpResponse.json(authResponse().account)
          : problem(401, 'Authentication is required')
      })
    )
    startSession(authResponse({}, 'expired-token'))

    const { data } = await api.GET('/api/v1/me')

    expect(data?.email).toBe('asha@example.com')
    expect(meAuth).toEqual(['Bearer expired-token', 'Bearer fresh-token'])
    expect(refreshAuth).toEqual([null])
  })

  it('never sends the access token to auth endpoints', async () => {
    const seen: Record<string, string | null> = {}
    server.use(
      http.post('*/api/v1/auth/:action', ({ request, params }) => {
        seen[String(params.action)] = request.headers.get('Authorization')
        return params.action === 'logout'
          ? new HttpResponse(null, { status: 204 })
          : HttpResponse.json(authResponse({}, 'token-b'))
      })
    )
    startSession(authResponse({}, 'token-a'))

    await refreshSession()
    await logout()

    expect(seen).toEqual({ refresh: null, logout: null })
  })

  it('keeps the session when the refresh gets no answer', async () => {
    server.use(
      http.post('*/api/v1/auth/refresh', () => HttpResponse.error()),
      http.get('*/api/v1/me', () => problem(401, 'Authentication is required'))
    )
    startSession(authResponse({}, 'token-a'))

    await expect(api.GET('/api/v1/me')).rejects.toBeInstanceOf(ApiUnavailableError)

    expect(getSession().status).toBe('authenticated')
    expect(getAccessToken()).toBe('token-a')
  })

  it('keeps the session when the refresh fails on the server', async () => {
    server.use(http.post('*/api/v1/auth/refresh', () => problem(503, 'Service unavailable')))
    startSession(authResponse({}, 'token-a'))

    await expect(refreshSession()).rejects.toBeInstanceOf(ApiUnavailableError)

    expect(getSession().status).toBe('authenticated')
  })

  it('keeps the session when logout gets no answer', async () => {
    server.use(http.post('*/api/v1/auth/logout', () => HttpResponse.error()))
    startSession(authResponse({}, 'token-a'))

    await expect(logout()).rejects.toBeInstanceOf(ApiUnavailableError)

    expect(getSession().status).toBe('authenticated')
  })

  it('marks an unanswered page-load check unreachable, and can retry it', async () => {
    server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.error(), { once: true }))

    await restoreSession()
    expect(getSession()).toEqual({ status: 'unreachable' })

    server.use(http.post('*/api/v1/auth/refresh', () => HttpResponse.json(authResponse())))
    await restoreSession()
    expect(getSession().status).toBe('authenticated')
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
