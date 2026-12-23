import { Loader2 } from 'lucide-react'
import { type ReactNode, useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { failureMessage, useAdminAction } from './api'

export const HEADING_ID = 'console-heading'

export function PageHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <title>{`${title} | Admin | SnapServe`}</title>
      {/* Focusable so focus has somewhere to go when the row it was on leaves the list. */}
      <h1 id={HEADING_ID} tabIndex={-1} className="font-bold text-headline outline-none">
        {title}
      </h1>
      {action}
    </header>
  )
}

/** Choices that live in the URL, shown as a row of pills. */
export function FilterLinks({
  label,
  options,
}: {
  label: string
  options: { label: string; to: string; active: boolean }[]
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {options.map((option) => (
          <li key={option.label}>
            <Link
              to={option.to}
              aria-current={option.active ? 'true' : undefined}
              className={cn(
                'inline-flex h-11 items-center rounded-full border bg-card px-4 font-semibold text-sm outline-none transition-colors hover:border-foreground/40 focus-visible:ring-[3px] focus-visible:ring-ring/50',
                option.active && 'border-foreground bg-foreground text-background'
              )}
            >
              {option.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** A link to the same page with some search parameters changed, back on page 1. */
export function useFilterHref() {
  const [params] = useSearchParams()
  return (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    next.delete('page')
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    const query = next.toString()
    return query ? `?${query}` : '?'
  }
}

export function usePageNumber(): number {
  const [params] = useSearchParams()
  const page = Number(params.get('page'))
  return Number.isInteger(page) && page > 0 ? page : 1
}

/** Rows while a list loads, an error with a retry if it fails, then whatever `children` draws. */
export function ListState<T>({
  query,
  label,
  children,
}: {
  query: {
    data: T | undefined
    isError: boolean
    isFetching: boolean
    /** True while the previous filter's or page's rows stand in for the ones being loaded. */
    isPlaceholderData?: boolean
    refetch: () => unknown
  }
  /** What is loading, e.g. "reviews". */
  label: string
  children: (data: T) => ReactNode
}) {
  if (query.data !== undefined) {
    const stale = query.isPlaceholderData === true
    return (
      <>
        <p role="status" className={cn(stale ? 'mb-3 flex items-center gap-2' : 'sr-only')}>
          {stale ? (
            <>
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              Loading {label}
            </>
          ) : null}
        </p>
        {/* These rows answer the previous question, so nothing on them can be acted on. */}
        <fieldset
          disabled={stale}
          aria-busy={stale}
          className={cn('min-w-0', stale && 'opacity-60')}
        >
          {children(query.data)}
        </fieldset>
      </>
    )
  }
  if (query.isError) {
    return (
      <ErrorState
        title={`The ${label} couldn’t be loaded`}
        actions={
          <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
            Try again
          </Button>
        }
      />
    )
  }
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">Loading {label}</span>
      {['a', 'b', 'c'].map((key) => (
        <Skeleton key={key} className="h-16" />
      ))}
    </div>
  )
}

export interface Confirmation {
  title: string
  description: ReactNode
  confirm: string
  sending: string
  done: string
  /** A change that only gives something back isn't styled as a risk. */
  harmless?: boolean
  /** Where focus goes on closing, when what opened this has gone by then. */
  returnTo?: () => HTMLElement | null
  run: () => Promise<void>
}

/**
 * Says plainly what is about to happen and does it only on a yes. The page holds it, so a refresh
 * that moves or removes the row it came from can't take it away.
 */
export function ConfirmDialog({
  request,
  onClose,
}: {
  request: Confirmation | null
  onClose: () => void
}) {
  return request ? <OpenConfirmDialog request={request} onClose={onClose} /> : null
}

function OpenConfirmDialog({ request, onClose }: { request: Confirmation; onClose: () => void }) {
  const change = useAdminAction(request.run)
  const opener = useRef(document.activeElement as HTMLElement | null)
  const keep = useRef<HTMLButtonElement>(null)
  const done = useRef(false)

  async function confirm() {
    try {
      await change.mutateAsync()
      done.current = true
      toast.success(request.done)
      onClose()
    } catch (error) {
      toast.error(failureMessage(error))
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || change.isPending ? undefined : onClose())}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          // The safe choice has focus, so a stray Enter does nothing.
          event.preventDefault()
          keep.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const back = request.returnTo?.() ?? opener.current
          if (back?.isConnected) back.focus()
          else document.getElementById(HEADING_ID)?.focus()
        }}
      >
        <DialogTitle>{request.title}</DialogTitle>
        <DialogDescription asChild>
          <div className="space-y-2">{request.description}</div>
        </DialogDescription>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button ref={keep} variant="outline" onClick={onClose} disabled={change.isPending}>
            Cancel
          </Button>
          <Button
            variant={request.harmless ? 'default' : 'destructive'}
            onClick={() => void confirm()}
            disabled={change.isPending}
          >
            {change.isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            {change.isPending ? request.sending : request.confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** A change that needs no confirmation: it only gives something back. */
export function ActionButton({
  action,
  done,
  children,
  label,
  className,
  ...props
}: {
  action: () => Promise<void>
  done: string
  children: ReactNode
  /** The accessible name, when the visible words don't say which row they act on. */
  label: string
  variant?: 'default' | 'outline' | 'link'
  className?: string
}) {
  const change = useAdminAction(action)
  const button = useRef<HTMLButtonElement>(null)
  const pressed = useRef(false)

  // The row may leave the list once the change shows; don't leave focus on nothing.
  useEffect(
    () => () => {
      if (pressed.current) {
        queueMicrotask(() => {
          if (document.activeElement === document.body) {
            document.getElementById(HEADING_ID)?.focus()
          }
        })
      }
    },
    []
  )

  async function run() {
    if (change.isPending) return
    pressed.current = true
    try {
      await change.mutateAsync()
      toast.success(done)
    } catch (error) {
      toast.error(failureMessage(error))
    }
  }

  return (
    <Button
      ref={button}
      type="button"
      // Not `disabled`, which would drop keyboard focus while the change is on its way.
      aria-disabled={change.isPending}
      aria-label={label}
      className={cn('aria-disabled:opacity-50', className)}
      onClick={() => void run()}
      {...props}
    >
      {change.isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
      {children}
    </Button>
  )
}
