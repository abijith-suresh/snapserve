/**
 * Role-aware navigation for the app shell.
 *
 * Accounts have exactly one role. Until sign-in lands (#12) every visitor is
 * a guest; the other entries describe where each role's nav is headed and
 * are only rendered once a real session supplies that role.
 */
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
    { label: 'Bookings', to: '/pro/bookings' },
    { label: 'My profile', to: '/pro/profile' },
  ],
  admin: [
    { label: 'Overview', to: '/admin' },
    { label: 'Pros', to: '/admin/pros' },
    { label: 'Reviews', to: '/admin/reviews' },
  ],
}

export function navFor(role: ViewerRole): NavItem[] {
  return NAV_BY_ROLE[role]
}

/** Placeholder until #12 provides a real session. */
export function useViewerRole(): ViewerRole {
  return 'guest'
}
