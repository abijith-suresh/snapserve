import { useSyncExternalStore } from 'react'
import type { components } from './generated/schema'

export type Account = components['schemas']['Account']
export type AccountRole = Account['role']
export type AuthResponse = components['schemas']['AuthResponse']

/**
 * Who is using the app. `loading` lasts until the first silent refresh settles on page load.
 * `expired` marks a session that ended under the person (refresh failed), so login can say so;
 * `logged-out` marks one they ended themselves, so guarded pages send them home, not to login.
 */
export type Session =
  | { status: 'loading' }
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

/** Ends the session locally. A session that was live is marked expired unless the person chose to leave. */
export function endSession(options: { loggedOut?: boolean } = {}) {
  const wasLive = session.status === 'authenticated'
  accessToken = null
  if (options.loggedOut) set({ status: 'anonymous', reason: 'logged-out' })
  else set(wasLive ? { status: 'anonymous', reason: 'expired' } : { status: 'anonymous' })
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
