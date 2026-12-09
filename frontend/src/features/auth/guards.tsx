import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { PageLoading } from '@/components/states/states'
import { type AccountRole, useSession } from '@/shared/api/session'
import { homeFor, loginPathFor, safeReturnTo } from './homes'

/**
 * Lets an account with one of `roles` through. Anonymous visitors go to login and come back here
 * afterwards, except right after logging out, which goes home. Signed-in accounts of another role
 * go to their own home.
 */
export function RequireRole({ roles }: { roles: AccountRole[] }) {
  const session = useSession()
  const location = useLocation()

  if (session.status === 'loading') return <PageLoading label="Checking your session" />
  if (session.status === 'anonymous') {
    if (session.reason === 'logged-out') return <Navigate to="/" replace />
    return <Navigate to={loginPathFor(location.pathname + location.search)} replace />
  }
  if (!roles.includes(session.account.role)) {
    return <Navigate to={homeFor(session.account.role)} replace />
  }
  return <Outlet />
}

/** Login and sign-up: once signed in, continue to `returnTo` or the role's home. */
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
