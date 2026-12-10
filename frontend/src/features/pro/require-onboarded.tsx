import { Navigate, Outlet } from 'react-router'
import { useMyProfile } from './api'
import { QueryState } from './query-state'

/**
 * The pro area past onboarding. A pro who hasn't finished set-up is sent to it, so no page shows
 * a half-built profile or lets them manage services before they have a profile.
 */
export function RequireOnboarded() {
  const profile = useMyProfile()

  return (
    <QueryState query={profile} title="Your pro account">
      {(data) =>
        data.onboarding.complete ? <Outlet /> : <Navigate to="/pro/onboarding" replace />
      }
    </QueryState>
  )
}
