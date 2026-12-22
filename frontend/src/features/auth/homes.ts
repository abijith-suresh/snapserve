import type { AccountRole } from '@/shared/api/session'

/** Where each role lands after logging in. */
export function homeFor(role: AccountRole): string {
  switch (role) {
    case 'CUSTOMER':
      return '/bookings'
    case 'PROVIDER':
      return '/pro/dashboard'
    case 'ADMIN':
      return '/admin'
  }
}

const AUTH_PAGES = ['/login', '/signup', '/become-a-pro', '/forgot-password', '/reset-password']

/**
 * A same-site path to go back to after login, or null. Rejects absolute and protocol-relative
 * URLs so a crafted link can't bounce someone off-site, and auth pages so login can't loop.
 */
export function safeReturnTo(value: string | null): string | null {
  if (!value?.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  const path = value.split(/[?#]/)[0] ?? ''
  if (AUTH_PAGES.includes(path)) return null
  return value
}

export function loginPathFor(returnTo: string): string {
  return `/login?returnTo=${encodeURIComponent(returnTo)}`
}

/** How the UI names each role. Pros are "providers" only in the API. */
export const ROLE_LABEL: Record<AccountRole, string> = {
  CUSTOMER: 'Customer',
  PROVIDER: 'Pro',
  ADMIN: 'Admin',
}
