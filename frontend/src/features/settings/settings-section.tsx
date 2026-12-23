import type { ReactNode } from 'react'
import { PageHeading } from '@/components/layout/page'

interface SettingsSectionProps {
  title: string
  /** The section's one main action, beside its heading. */
  action?: ReactNode
  children: ReactNode
}

/**
 * A section's heading and content, the same shape for every one. Content fills the column and lays
 * itself out by the column's width, so related fields sit side by side where they fit.
 */
export function SettingsSection({ title, action, children }: SettingsSectionProps) {
  return (
    <div className="@container">
      <title>{`${title} | SnapServe`}</title>
      <PageHeading title={title} action={action} />
      <div className="mt-8">{children}</div>
    </div>
  )
}
