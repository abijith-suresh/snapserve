import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface SettingsSectionProps {
  title: string
  /** The section's one main action, beside its heading. */
  action?: ReactNode
  /** For content that needs the whole column, such as a week of hours. */
  wide?: boolean
  children: ReactNode
}

/** A section's heading and content, the same shape for every one. */
export function SettingsSection({ title, action, wide, children }: SettingsSectionProps) {
  return (
    <div className={cn('w-full', wide ? 'max-w-4xl' : 'max-w-3xl')}>
      <title>{`${title} | SnapServe`}</title>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="font-bold text-headline">{title}</h1>
        {action}
      </div>
      <div className="mt-8">{children}</div>
    </div>
  )
}
