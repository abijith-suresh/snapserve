import { ArrowLeft } from 'lucide-react'
import { type ComponentProps, createContext, type ReactNode, useContext } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'

/** Set inside a page, so a loading or error state in one of its parts isn't placed twice. */
const InPage = createContext(false)

interface PageProps extends ComponentProps<'div'> {
  /** `narrow` is for log in, sign up, password and set-up forms. */
  width?: 'full' | 'narrow'
  /** `none` leaves the space above and below to the caller, as the landing page's bands do. */
  spacing?: 'page' | 'none'
}

/**
 * The one page container: its width and side padding are the header's and footer's too, so every
 * page's left edge lines up with the logo. Widths come from the tokens in index.css; a test stops
 * pages from setting their own.
 */
export function Page({ width = 'full', spacing = 'page', className, ...props }: PageProps) {
  if (useContext(InPage)) return <div className={cn('w-full', className)} {...props} />
  return (
    <InPage value>
      <div
        className={cn(
          'mx-auto w-full px-gutter',
          width === 'narrow' ? 'max-w-narrow' : 'max-w-page',
          spacing === 'page' && 'pt-page-top pb-page-bottom',
          className
        )}
        {...props}
      />
    </InPage>
  )
}

interface BackLinkProps {
  to: string
  state?: unknown
  children: ReactNode
}

/** The way back to where a page was opened from, above its heading. */
export function BackLink({ to, state, children }: BackLinkProps) {
  return (
    <Link
      to={to}
      state={state}
      className="-mt-3 mb-1 inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {children}
    </Link>
  )
}

interface PageHeadingProps extends Omit<ComponentProps<'h1'>, 'title' | 'className'> {
  title: ReactNode
  back?: { to: string; label: string }
  /** The page's one main action, on the right. */
  action?: ReactNode
}

/** A page's heading, the same on every one. Extra props, such as `ref`, go to the `h1`. */
export function PageHeading({ title, back, action, ...props }: PageHeadingProps) {
  return (
    <div>
      {back ? <BackLink to={back.to}>{back.label}</BackLink> : null}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1
          {...props}
          className="min-w-0 break-words rounded-sm font-bold text-headline outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {title}
        </h1>
        {action}
      </div>
    </div>
  )
}
