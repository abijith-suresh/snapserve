import { useSyncExternalStore } from 'react'
import type { components } from './generated/schema'

export type Account = components['schemas']['Account']
export type AccountRole = Account['role']
export type AuthResponse = components['schemas']['AuthResponse']

/**
 * Who is using the app. `loading` lasts until the first silent refresh settles on page load.
 * `expired` marks a session that ended under the person (refresh failed), so login can say so;
 * `logged-out` marks one they ended themselves, so guarded pages send them home, not to login.
 * `unreachable` means the check on page load got no answer from the API; it can be retried.
 */
export type Session =
  | { status: 'loading' }
  | { status: 'unreachable' }
  | { status: 'anonymous'; reason?: 'expired' | 'logged-out' }
  | { status: 'authenticated'; account: Account }

/** The access token lives only in memory; the refresh token is an httpOnly cookie we never see. */
let accessToken: string | null = null
let session: Session = { status: 'loading' }
const listeners = new Set<() => void>()

function set(next: Session) {
  session = next
  for (const listener of listeners) listener()
}

/**
 * Remembers only that someone was signed in here, never a token, so `/` can tell a visitor apart
 * before the session check answers.
 */
const SIGNED_IN_KEY = 'snapserve-signed-in'

export function wasSignedIn(): boolean {
  try {
    return window.localStorage.getItem(SIGNED_IN_KEY) !== null
  } catch {
    return false
  }
}

function rememberSignedIn(signedIn: boolean) {
  try {
    if (signedIn) window.localStorage.setItem(SIGNED_IN_KEY, '1')
    else window.localStorage.removeItem(SIGNED_IN_KEY)
  } catch {
    // Storage can be blocked; `/` then shows the marketing page while the check runs.
  }
}

export function getSession(): Session {
  return session
}

export function getAccessToken(): string | null {
  return accessToken
}

export function startSession(auth: AuthResponse) {
  accessToken = auth.accessToken
  rememberSignedIn(true)
  set({ status: 'authenticated', account: auth.account })
}

/** The signed-in account changed (e.g. a new display name); the token stays as it is. */
export function updateSessionAccount(
  changes: Partial<Pick<Account, 'displayName' | 'phone' | 'photoUrl'>>
) {
  if (session.status !== 'authenticated') return
  set({ status: 'authenticated', account: { ...session.account, ...changes } })
}

/** Session storage keys under this hold what a person typed, such as a booking's address. */
export const DRAFT_PREFIX = 'snapserve:booking:'

function forgetDrafts() {
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith(DRAFT_PREFIX)) window.sessionStorage.removeItem(key)
    }
  } catch {
    // Storage can be blocked, and then nothing was written either.
  }
}

/** Ends the session locally. A session that was live is marked expired unless the person chose to leave. */
export function endSession(options: { loggedOut?: boolean } = {}) {
  const wasLive = session.status === 'authenticated'
  accessToken = null
  rememberSignedIn(false)
  // Someone who leaves takes what they typed with them; a session that ran out keeps it.
  if (options.loggedOut) {
    forgetDrafts()
    set({ status: 'anonymous', reason: 'logged-out' })
  } else set(wasLive ? { status: 'anonymous', reason: 'expired' } : { status: 'anonymous' })
}

/** The page-load session check is (re)starting. */
export function markSessionChecking() {
  set({ status: 'loading' })
}

/** The page-load session check got no answer; the person can retry. */
export function markSessionUnreachable() {
  set({ status: 'unreachable' })
}

/** Test seam: back to the state of a fresh page load. */
export function resetSession() {
  accessToken = null
  set({ status: 'loading' })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession)
}
