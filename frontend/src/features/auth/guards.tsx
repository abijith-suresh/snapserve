import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { ErrorState, PageLoading } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { restoreSession } from '@/shared/api/client'
import { type AccountRole, useSession, wasSignedIn } from '@/shared/api/session'
import { homeFor, loginPathFor, safeReturnTo } from './homes'

/**
 * Lets an account with one of `roles` through. Anonymous visitors go to login and come back here
 * afterwards, except right after logging out, which goes home. Signed-in accounts of another role
 * go to their own home. If the session couldn't be checked, the person can try again.
 */
export function RequireRole({ roles }: { roles: AccountRole[] }) {
  const session = useSession()
  const location = useLocation()

  if (session.status === 'loading') return <PageLoading label="Checking your session" />
  if (session.status === 'unreachable') return <SessionUnreachable />
  if (session.status === 'anonymous') {
    if (session.reason === 'logged-out') return <Navigate to="/" replace />
    return <Navigate to={loginPathFor(location.pathname + location.search)} replace />
  }
  if (!roles.includes(session.account.role)) {
    return <Navigate to={homeFor(session.account.role)} replace />
  }
  return <Outlet />
}

/**
 * The root address: the marketing page is for visitors, everyone signed in goes to their home. A
 * pro still in set-up is sent on to it from there. While the session is being checked, a browser
 * that wasn't signed in shows the page at once and one that was waits, so neither sees a flash.
 */
export function VisitorOnly({ children }: { children: ReactNode }) {
  const session = useSession()

  if (session.status === 'authenticated') {
    return <Navigate to={homeFor(session.account.role)} replace />
  }
  if (session.status !== 'anonymous' && wasSignedIn()) {
    return session.status === 'loading' ? (
      <PageLoading label="Checking your session" />
    ) : (
      <SessionUnreachable />
    )
  }
  return children
}

/**
 * Login and sign-up: once signed in, continue to `returnTo` or the role's home. The forms still
 * show when the session couldn't be checked; submitting them is the retry.
 */
export function GuestOnly() {
  const session = useSession()
  const [params] = useSearchParams()

  if (session.status === 'loading') return <PageLoading label="Checking your session" />
  if (session.status === 'authenticated') {
    const target = safeReturnTo(params.get('returnTo')) ?? homeFor(session.account.role)
    return <Navigate to={target} replace />
  }
  return <Outlet />
}

function SessionUnreachable() {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-16 sm:px-8">
      <ErrorState
        titleAs="h1"
        title="We couldn’t check your session"
        description={<p>SnapServe couldn’t be reached. Check your connection and try again.</p>}
        actions={<Button onClick={() => void restoreSession()}>Try again</Button>}
      />
    </div>
  )
}
