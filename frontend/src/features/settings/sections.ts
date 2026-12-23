import type { ProSetupState } from '@/features/pro/api'
import type { AccountRole } from '@/shared/api/session'

export interface SettingsSectionLink {
  label: string
  to: string
}

export interface SettingsGroup {
  /** Shown above the links; a role with one group needs none. */
  title?: string
  links: SettingsSectionLink[]
}

const PROFILE = { label: 'Profile', to: '/settings/profile' }
const SERVICES = { label: 'Services', to: '/settings/services' }
const HOURS = { label: 'Working hours', to: '/settings/hours' }
const DETAILS = { label: 'Details', to: '/settings/details' }
const ADDRESS = { label: 'Address', to: '/settings/address' }
const PASSWORD = { label: 'Password', to: '/settings/password' }
const PREFERENCES = { label: 'Preferences', to: '/settings/preferences' }

/** What each role can set. A pro's business sections wait until set-up is finished. */
export function settingsGroups(role: AccountRole, proSetup: ProSetupState): SettingsGroup[] {
  switch (role) {
    case 'CUSTOMER':
      return [{ links: [DETAILS, ADDRESS, PASSWORD, PREFERENCES] }]
    case 'ADMIN':
      return [{ links: [DETAILS, PASSWORD, PREFERENCES] }]
    case 'PROVIDER': {
      const account = { title: 'Account', links: [DETAILS, PASSWORD, PREFERENCES] }
      if (proSetup === 'pending') return [account]
      return [{ title: 'Business', links: [PROFILE, SERVICES, HOURS] }, account]
    }
  }
}
