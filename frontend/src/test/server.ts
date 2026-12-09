import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import type { components } from '@/shared/api/generated/schema'

type Account = components['schemas']['Account']
type AuthResponse = components['schemas']['AuthResponse']
type ApiProblem = components['schemas']['ApiProblem']

/** Stubs the API at the HTTP boundary. Tests add handlers with `server.use(...)`. */
export const server = setupServer(
  // By default nobody is signed in: the silent refresh on load finds no cookie.
  http.post('*/api/v1/auth/refresh', () => problem(401, 'Your session has ended. Log in again.'))
)

export function account(overrides: Partial<Account> = {}): Account {
  return {
    id: '7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0001',
    email: 'asha@example.com',
    displayName: 'Asha Rao',
    role: 'CUSTOMER',
    createdAt: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

export function authResponse(
  overrides: Partial<Account> = {},
  accessToken = 'access-1'
): AuthResponse {
  return { accessToken, tokenType: 'Bearer', expiresIn: 900, account: account(overrides) }
}

export function problem(
  status: number,
  detail: string,
  fieldErrors?: Record<string, string>
): HttpResponse<ApiProblem> {
  return HttpResponse.json(
    { type: 'about:blank', title: 'Error', status, detail, instance: '/api', fieldErrors },
    { status, headers: { 'Content-Type': 'application/problem+json' } }
  )
}

export { HttpResponse, http }
