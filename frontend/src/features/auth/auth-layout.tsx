import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'

/** The narrow column the sign-in pages start from, centred, its text left-aligned. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-lg px-5 py-12 sm:px-8 lg:py-20">{children}</div>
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
