import type { ProSetupState } from '@/features/pro/api'
import { type AccountRole, useSession } from '@/shared/api/session'

/** Role-aware navigation for the app shell. Accounts have exactly one role. */
export type ViewerRole = 'guest' | 'customer' | 'provider' | 'admin'

export interface NavItem {
  label: string
  to: string
}

const NAV_BY_ROLE: Record<ViewerRole, NavItem[]> = {
  guest: [
    { label: 'Find a pro', to: '/pros' },
    { label: 'Become a pro', to: '/become-a-pro' },
  ],
  customer: [
    { label: 'Find a pro', to: '/pros' },
    { label: 'My bookings', to: '/bookings' },
  ],
  provider: [
    { label: 'Dashboard', to: '/pro/dashboard' },
    { label: 'Services', to: '/pro/services' },
    { label: 'Hours', to: '/pro/hours' },
    { label: 'Bookings', to: '/pro/bookings' },
    { label: 'My profile', to: '/pro/profile' },
  ],
  admin: [
    { label: 'Overview', to: '/admin' },
    { label: 'Pros', to: '/admin/pros' },
    { label: 'Reviews', to: '/admin/reviews' },
  ],
}

const VIEWER_ROLE: Record<AccountRole, ViewerRole> = {
  CUSTOMER: 'customer',
  PROVIDER: 'provider',
  ADMIN: 'admin',
}

/** A pro mid-onboarding sees only the way back to it; the rest of the pro area waits. */
const PRO_SETUP_NAV: NavItem[] = [{ label: 'Finish set-up', to: '/pro/onboarding' }]

/** A pro's links depend on their set-up, so none show until their profile has loaded. */
export function navFor(role: ViewerRole, options: { proSetup?: ProSetupState } = {}): NavItem[] {
  if (role !== 'provider') return NAV_BY_ROLE[role]
  switch (options.proSetup ?? 'complete') {
    case 'loading':
      return []
    case 'pending':
      return PRO_SETUP_NAV
    case 'complete':
      return NAV_BY_ROLE.provider
  }
}

/** The signed-in account's role, or `guest` (also while the session is still being restored). */
export function useViewerRole(): ViewerRole {
  const session = useSession()
  return session.status === 'authenticated' ? VIEWER_ROLE[session.account.role] : 'guest'
}
