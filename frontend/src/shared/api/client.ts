import createClient from 'openapi-fetch'
import type { components, paths } from './generated/schema'
import {
  endSession,
  getAccessToken,
  getSession,
  markSessionChecking,
  markSessionUnreachable,
  startSession,
} from './session'

export type ApiProblem = components['schemas']['ApiProblem']

const AUTH_PATH = '/api/v1/auth/'
const REFRESH_LOCK = 'snapserve-refresh'

/**
 * The API gave no answer about the session (network failure or a 5xx). Retryable: the session is
 * left as it was.
 */
export class ApiUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('SnapServe couldn’t be reached', { cause })
    this.name = 'ApiUnavailableError'
  }
}

function isAuthCall(request: Request): boolean {
  return new URL(request.url).pathname.startsWith(AUTH_PATH)
}

/**
 * Auth endpoints never get the access token: they authenticate with the body or the refresh
 * cookie, and an expired token there would only get the request rejected.
 */
function withToken(request: Request): Request {
  const token = getAccessToken()
  if (token && !isAuthCall(request)) request.headers.set('Authorization', `Bearer ${token}`)
  return request
}

function signedInId(): string | null {
  const session = getSession()
  return session.status === 'authenticated' ? session.account.id : null
}

/**
 * Sends the access token, and on a 401 refreshes the session once and retries. Auth endpoints are
 * never retried: their 401s are answers, not expired tokens. Nor is a call retried when the refresh
 * signs in a different account (another tab logged in as someone else): it must not run as them.
 * If the refresh gets no answer the call rejects with {@link ApiUnavailableError} and the session
 * is kept.
 */
async function authFetch(request: Request): Promise<Response> {
  const hadToken = getAccessToken() !== null
  const retry = isAuthCall(request) ? null : request.clone()
  const sentBy = signedInId()
  const response = await fetch(withToken(request))
  if (response.status !== 401 || !retry || !hadToken) return response
  if (!(await refreshSession()) || signedInId() !== sentBy) return response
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
 * token, which the API would treat as theft.
 *
 * Resolves true with a fresh session, or false once the API says the session is over (401), which
 * ends it locally. Rejects with {@link ApiUnavailableError} when there is no answer (network
 * failure, 5xx); the session is kept so the person can try again.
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
  let result: Awaited<ReturnType<typeof postRefresh>>
  try {
    result = await postRefresh()
  } catch (error) {
    throw new ApiUnavailableError(error)
  }
  if (result.data) {
    startSession(result.data)
    return true
  }
  if (result.response.status === 401) {
    endSession()
    return false
  }
  throw new ApiUnavailableError(result.error)
}

function postRefresh() {
  return api.POST('/api/v1/auth/refresh')
}

/**
 * Ends this device's session on the server, then locally. Without an answer from the server the
 * session is kept and this rejects with {@link ApiUnavailableError}: ending it only locally would
 * leave the refresh cookie live, and the next page load would sign the person straight back in.
 */
export async function logout(): Promise<void> {
  let status: number
  try {
    status = (await api.POST('/api/v1/auth/logout')).response.status
  } catch (error) {
    throw new ApiUnavailableError(error)
  }
  if (status >= 500) throw new ApiUnavailableError()
  endSession({ loggedOut: true })
}

/**
 * On page load, or when retrying after the API was unreachable, silently swaps the refresh cookie
 * (if any) for a session. Never rejects: with no answer the session becomes `unreachable`.
 */
export async function restoreSession(): Promise<void> {
  const { status } = getSession()
  if (status !== 'loading' && status !== 'unreachable') return
  if (status === 'unreachable') markSessionChecking()
  try {
    await refreshSession()
  } catch {
    if (getSession().status === 'loading') markSessionUnreachable()
  }
}

export function isProblem(value: unknown): value is ApiProblem {
  return typeof value === 'object' && value !== null && 'status' in value && 'detail' in value
}
