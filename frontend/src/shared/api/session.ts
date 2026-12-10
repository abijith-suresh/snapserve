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

export function getSession(): Session {
  return session
}

export function getAccessToken(): string | null {
  return accessToken
}

export function startSession(auth: AuthResponse) {
  accessToken = auth.accessToken
  set({ status: 'authenticated', account: auth.account })
}

/** The signed-in account changed (e.g. a new display name); the token stays as it is. */
export function updateSessionAccount(
  changes: Partial<Pick<Account, 'displayName' | 'phone' | 'photoUrl'>>
) {
  if (session.status !== 'authenticated') return
  set({ status: 'authenticated', account: { ...session.account, ...changes } })
}

/** Ends the session locally. A session that was live is marked expired unless the person chose to leave. */
export function endSession(options: { loggedOut?: boolean } = {}) {
  const wasLive = session.status === 'authenticated'
  accessToken = null
  if (options.loggedOut) set({ status: 'anonymous', reason: 'logged-out' })
  else set(wasLive ? { status: 'anonymous', reason: 'expired' } : { status: 'anonymous' })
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
