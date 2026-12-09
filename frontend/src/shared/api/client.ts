import createClient from 'openapi-fetch'
import type { components, paths } from './generated/schema'
import { endSession, getAccessToken, getSession, startSession } from './session'

export type ApiProblem = components['schemas']['ApiProblem']

const AUTH_PATH = '/api/v1/auth/'
const REFRESH_LOCK = 'snapserve-refresh'

function withToken(request: Request): Request {
  const token = getAccessToken()
  if (token) request.headers.set('Authorization', `Bearer ${token}`)
  return request
}

/**
 * Sends the access token, and on a 401 refreshes the session once and retries. Auth endpoints are
 * never retried: their 401s are answers, not expired tokens.
 */
async function authFetch(request: Request): Promise<Response> {
  const isAuthCall = new URL(request.url).pathname.startsWith(AUTH_PATH)
  const hadToken = getAccessToken() !== null
  const retry = isAuthCall ? null : request.clone()
  const response = await fetch(withToken(request))
  if (response.status !== 401 || !retry || !hadToken) return response
  if (!(await refreshSession())) return response
  return fetch(withToken(retry))
}

/** Absolute base so requests also resolve outside a browser (tests); paths carry /api/v1. */
export const api = createClient<paths>({
  baseUrl: globalThis.location?.origin ?? '',
  fetch: authFetch,
})

let inflight: Promise<boolean> | null = null

/**
 * Swaps the refresh cookie for a new access token. Concurrent callers share one request, and
 * across tabs a Web Lock serialises refreshes so two tabs never present the same (single-use)
 * token, which the API would treat as theft. Resolves false, with the session ended, on failure.
 */
export function refreshSession(): Promise<boolean> {
  inflight ??= lockedRefresh().finally(() => {
    inflight = null
  })
  return inflight
}

function lockedRefresh(): Promise<boolean> {
  const locks = globalThis.navigator?.locks
  return locks ? locks.request(REFRESH_LOCK, refreshOnce) : refreshOnce()
}

async function refreshOnce(): Promise<boolean> {
  try {
    const { data } = await api.POST('/api/v1/auth/refresh')
    if (data) {
      startSession(data)
      return true
    }
  } catch {
    // Network failure: treat as signed out; the next action can try again.
  }
  endSession()
  return false
}

/** Ends this device's session on the server (best effort) and locally. */
export async function logout(): Promise<void> {
  try {
    await api.POST('/api/v1/auth/logout')
  } catch {
    // The cookie may outlive a failed call, but it is useless without an access token in memory.
  }
  endSession({ loggedOut: true })
}

/** On page load, silently swap the refresh cookie (if any) for a session. Runs at most once. */
export function restoreSession(): Promise<boolean> {
  return getSession().status === 'loading' ? refreshSession() : Promise.resolve(false)
}

export function isProblem(value: unknown): value is ApiProblem {
  return typeof value === 'object' && value !== null && 'status' in value && 'detail' in value
}
