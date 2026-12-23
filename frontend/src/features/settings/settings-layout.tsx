import { Navigate, Outlet, useLocation } from 'react-router'
import { PageHeading } from '@/components/layout/page'
import { SectionLayout, SectionNav, useWide } from '@/components/layout/section-layout'
import { useProSetupState } from '@/features/pro/api'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { settingsGroups } from './sections'

/** Settings for every role. `/settings` lists the sections on a phone. */
export function SettingsLayout() {
  const { pathname } = useLocation()
  const account = useSignedInAccount()
  const proSetup = useProSetupState()
  const wide = useWide()
  const groups = settingsGroups(account.role, proSetup)
  const atIndex = /^\/settings\/?$/.test(pathname)
  // Held unseen until a pro's profile says whether they have business sections.
  const holding = account.role === 'PROVIDER' && proSetup === 'loading'

  if (atIndex && wide) {
    const first = groups[0]?.links[0]
    return holding || !first ? null : <Navigate to={first.to} replace />
  }

  return (
    <SectionLayout name="Settings" root="/settings" groups={groups} holding={holding}>
      {atIndex ? (
        <>
          <title>Settings | SnapServe</title>
          <div className="mb-6">
            <PageHeading title="Settings" />
          </div>
          <SectionNav name="Settings" root="/settings" groups={groups} holding={holding} list />
        </>
      ) : (
        <Outlet />
      )}
    </SectionLayout>
  )
}
