import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { Page } from '@/components/layout/page'
import { cn } from '@/lib/utils'

/** The narrow column the sign-in pages start from, centred, its text left-aligned. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return <Page width="narrow">{children}</Page>
}

/** A text link in the running copy of the sign-in pages. */
export function AuthLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        'rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className
      )}
      {...props}
    />
  )
}
