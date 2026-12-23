import { type ReactNode, useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { formatDuration } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import { bookingDay, timeRange } from './format'
import type { Quote } from './quote'
import { type Change, changeSummary } from './terms-changed'

export interface ReviewStepProps {
  title: string
  start: string
  minutes: number
  timeZone: string
  address: { line1: string; line2: string; city: string; postalCode: string }
  note: string
  /** What the pro changed, when the server answered with new terms; empty otherwise. */
  changes: Change[]
  onEdit: (step: 1 | 2) => void
}

/**
 * Everything that will be sent, each fact once, with a way back to change it. The price is
 * ReviewPrice, which the flow puts by the send button. Returns the parts loose, for the flow's grid.
 */
export function ReviewStep({
  title,
  start,
  minutes,
  timeZone,
  address,
  note,
  changes,
  onEdit,
}: ReviewStepProps) {
  const end = new Date(Date.parse(start) + minutes * 60_000).toISOString()
  const renamed = changed(changes, 'Service')
  const length = changed(changes, 'Length', 'Your booking')
  const minimum = changed(changes, 'Shortest booking')

  // Announced, and brought into view above the sticky button.
  const alert = useRef<HTMLParagraphElement>(null)
  const summary = changes.length ? changeSummary(changes) : null
  useEffect(() => {
    if (summary) alert.current?.focus()
  }, [summary])

  return (
    <>
      {summary ? (
        <p
          ref={alert}
          tabIndex={-1}
          role="alert"
          className="rounded-xl bg-signal-soft px-4 py-3 font-semibold text-signal-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:col-span-2 lg:row-start-1"
        >
          {summary}
        </p>
      ) : null}

      <dl className="divide-y rounded-2xl border bg-card px-5 sm:px-6 lg:col-start-1 lg:row-start-2">
        <Part term="Service" edit="service" onEdit={() => onEdit(1)}>
          <span className="font-semibold">{title}</span>
          {renamed ? <Was>{renamed.before}</Was> : null}
        </Part>
        <Part term="When" edit="time" onEdit={() => onEdit(1)}>
          <span className="block font-semibold">{bookingDay(start, timeZone)}</span>
          <span className="block tabular-nums">{timeRange(start, end, timeZone)}</span>
          {length ? (
            <span className="block text-sm">
              Now {formatDuration(minutes)}, was {length.before}.
            </span>
          ) : null}
          {minimum ? (
            <span className="block text-sm">The shortest booking is now {minimum.after}.</span>
          ) : null}
        </Part>
        <Part term="Where" edit="address" onEdit={() => onEdit(2)}>
          <span className="block">{address.line1}</span>
          {address.line2 ? <span className="block">{address.line2}</span> : null}
          <span className="block">
            {address.city} {address.postalCode}
          </span>
        </Part>
        <Part term="Note" edit="note" onEdit={() => onEdit(2)}>
          {note ? (
            <span className="block whitespace-pre-line">{note}</span>
          ) : (
            <span className="text-muted-foreground">None</span>
          )}
        </Part>
      </dl>
    </>
  )
}

/** The price, with what it was if the pro has changed it: a line in the bar, or a box. */
export function ReviewPrice({
  price,
  changes,
  className,
}: {
  price: Quote
  changes: Change[]
  className?: string
}) {
  const rate = changed(changes, 'Rate')
  const pricing = changed(changes, 'Pricing')
  const total = changed(changes, 'Price', 'Estimated total')
  return (
    <dl
      className={cn(
        'flex items-baseline justify-between gap-4 sm:rounded-2xl sm:border sm:bg-card sm:px-6 sm:py-4',
        className
      )}
    >
      <dt className="text-muted-foreground text-sm">Price</dt>
      <dd className="text-right">
        {total ? (
          <span className="mr-3 text-muted-foreground tabular-nums line-through">
            <span className="sr-only">was </span>
            {total.before}
          </span>
        ) : null}
        <span className="font-bold text-2xl tabular-nums tracking-tight">{price.total}</span>
        {price.estimate ? (
          <span className="ml-2 text-muted-foreground text-sm">estimate</span>
        ) : null}
        {rate ? (
          <span className="block text-sm">
            Now {rate.after}, was {rate.before}.
          </span>
        ) : null}
        {pricing ? (
          <span className="block text-sm">
            Now {pricing.after.toLowerCase()}, was {pricing.before?.toLowerCase()}.
          </span>
        ) : null}
      </dd>
    </dl>
  )
}

/** The first of these terms that isn't what it was. */
function changed(changes: Change[], ...labels: string[]): Change | undefined {
  return changes.find((change) => change.before !== undefined && labels.includes(change.label))
}

function Was({ children }: { children: ReactNode }) {
  return (
    <span className="block text-muted-foreground text-sm">
      <span className="sr-only">was </span>
      <span className="line-through">{children}</span>
    </span>
  )
}

function Part({
  term,
  edit,
  onEdit,
  children,
}: {
  term: string
  edit: string
  onEdit: () => void
  children: ReactNode
}) {
  return (
    // Term, value and Edit in columns on a wide screen, so Edit stays near what it changes.
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 py-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
      <dt className="text-muted-foreground text-sm sm:pt-0.5">{term}</dt>
      <dd className="col-start-1 mt-0.5 break-words sm:col-start-2 sm:row-start-1 sm:mt-0">
        {children}
      </dd>
      {/* Inside a dd so the list stays terms and descriptions only. */}
      <dd className="col-start-2 row-span-2 row-start-1 sm:col-start-3 sm:-mt-2.5">
        <Button
          type="button"
          variant="link"
          className="h-11 min-w-11 px-0"
          aria-label={`Edit ${edit}`}
          onClick={onEdit}
        >
          Edit
        </Button>
      </dd>
    </div>
  )
}
