import { CircleAlert, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'

/** Whether what's on screen has caught up since an action was refused. */
export type Freshness = 'refreshing' | 'fresh' | 'failed'

const DETAIL: Record<Freshness, string> = {
  refreshing: 'Refreshing what you see…',
  fresh: 'What you see below is up to date.',
  failed: 'This page couldn’t be refreshed, so it may be out of date.',
}

/**
 * Says why an action didn't happen, when the booking turned out to have moved on. It takes focus,
 * so it is announced and in view even though the button that was pressed may be gone.
 */
export function Notice({
  message,
  freshness,
  onRetry,
  onDismiss,
}: {
  message: string
  freshness: Freshness
  onRetry: () => void
  onDismiss: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (message) ref.current?.focus()
  }, [message])

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className="mb-8 flex items-start gap-3 rounded-2xl bg-signal-soft p-4 text-signal-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{message}</p>
        <p className="text-sm">{DETAIL[freshness]}</p>
        {freshness === 'failed' ? (
          <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </div>
      {freshness === 'fresh' ? (
        <Button variant="ghost" size="icon-sm" onClick={onDismiss}>
          <X aria-hidden="true" />
          <span className="sr-only">Dismiss</span>
        </Button>
      ) : null}
    </div>
  )
}
