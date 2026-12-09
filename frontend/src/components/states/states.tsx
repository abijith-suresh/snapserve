import { CircleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface StateProps {
  icon?: LucideIcon
  title: string
  description?: ReactNode
  /** Buttons or links that tell the person what to do next. */
  actions?: ReactNode
  /** Use h1 when the state is the whole page. */
  titleAs?: 'h1' | 'h2' | 'h3'
  className?: string
}

/** Nothing to show yet. Always say what the person can do about it. */
export function EmptyState({
  icon: Icon,
  title,
  titleAs: Heading = 'h2',
  description,
  actions,
  className,
}: StateProps) {
  return (
    <section
      className={cn(
        'flex flex-col items-center rounded-2xl border border-dashed bg-card/60 px-6 py-12 text-center sm:py-16',
        className
      )}
    >
      {Icon ? (
        <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground">
          <Icon aria-hidden="true" className="size-7" strokeWidth={1.75} />
        </span>
      ) : null}
      <Heading className="font-semibold text-title">{title}</Heading>
      {description ? (
        <div className="mt-2 max-w-md text-muted-foreground">{description}</div>
      ) : null}
      {actions ? <div className="mt-6 flex flex-wrap justify-center gap-3">{actions}</div> : null}
    </section>
  )
}

/** Something failed. Say what happened and how to recover; never apologise vaguely. */
export function ErrorState({
  icon: Icon = CircleAlert,
  titleAs: Heading = 'h2',
  title,
  description,
  actions,
  className,
}: StateProps) {
  return (
    <section
      role="alert"
      className={cn(
        'flex flex-col items-center rounded-2xl border border-destructive/30 bg-destructive-soft/60 px-6 py-12 text-center sm:py-16',
        className
      )}
    >
      <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-destructive-soft text-destructive">
        <Icon aria-hidden="true" className="size-7" strokeWidth={1.75} />
      </span>
      <Heading className="font-semibold text-title">{title}</Heading>
      {description ? (
        <div className="mt-2 max-w-md text-muted-foreground">{description}</div>
      ) : null}
      {actions ? <div className="mt-6 flex flex-wrap justify-center gap-3">{actions}</div> : null}
    </section>
  )
}

/** Placeholder while a page's data loads: a heading bar and a few content rows. */
export function PageLoading({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-10 w-2/3 max-w-md" />
      <Skeleton className="mt-4 h-5 w-1/2 max-w-sm" />
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {['a', 'b', 'c'].map((key) => (
          <div key={key} className="rounded-xl border bg-card p-5">
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
            <Skeleton className="mt-5 h-3 w-full" />
            <Skeleton className="mt-2 h-3 w-5/6" />
          </div>
        ))}
      </div>
    </div>
  )
}
