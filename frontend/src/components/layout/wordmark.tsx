import { Link } from 'react-router'
import { cn } from '@/lib/utils'

/** The SnapServe mark: a roofline over a tick, in fixed brand colours for both themes (mirrors public/favicon.svg). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn('size-8', className)}>
      <rect width="32" height="32" rx="9" fill="#3a3fb0" />
      <path
        d="M7.5 15.25 16 8l8.5 7.25"
        fill="none"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="#ffffff"
      />
      <path
        d="m11.75 19.5 3 3 5.75-6"
        fill="none"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="#f0b23a"
      />
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      className={cn(
        'inline-flex items-center gap-2.5 rounded-lg font-bold text-[1.3125rem] tracking-[-0.03em] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className
      )}
    >
      <LogoMark />
      <span>SnapServe</span>
    </Link>
  )
}
