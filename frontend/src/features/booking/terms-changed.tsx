import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDuration, formatInr } from '@/features/pro/format'
import type { RevisedQuote } from './api'
import type { QuotableOffering } from './quote'

/** What the customer's page showed when they sent the request. */
export interface ShownTerms {
  terms: QuotableOffering
  minutes: number
  total: string
}

interface Change {
  label: string
  before: string
  after: string
}

/**
 * The pro changed the service between the page loading and the request: what changed, and one
 * button to book on the new terms. Everything else the customer entered stays as it was.
 */
export function TermsChanged({
  name,
  shown,
  revised,
  formId,
}: {
  name: string
  shown: ShownTerms
  revised: RevisedQuote
  formId: string
}) {
  const changes = describeChanges(shown, revised)
  return (
    <div
      role="alert"
      className="rounded-xl border border-signal/60 bg-signal-soft p-4 text-signal-foreground text-sm"
    >
      <p className="flex items-center gap-2 font-semibold">
        <RefreshCw aria-hidden="true" className="size-4 shrink-0" />
        {name} changed this service
      </p>
      {changes.length ? (
        <dl className="mt-2 grid gap-1">
          {changes.map((change) => (
            <div key={change.label} className="flex flex-wrap gap-x-2">
              <dt>{change.label}:</dt>
              <dd className="tabular-nums">
                <span className="line-through decoration-2 opacity-80">{change.before}</span>
                <span aria-hidden="true"> → </span>
                <span className="sr-only">, now </span>
                <span className="font-semibold">{change.after}</span>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <p className="mt-2 text-foreground/80">
        Your time, address and note are kept. Book again to agree to the new terms.
      </p>
      <Button type="submit" form={formId} className="mt-3 w-full">
        Book at {formatInr(revised.agreedPrice)}
        {revised.estimate ? ' (estimate)' : ''}
      </Button>
    </div>
  )
}

const PRICING = { FIXED: 'Fixed price', HOURLY: 'Hourly rate' } as const

/** The lines worth showing: only what changed, and the new total. */
export function describeChanges(shown: ShownTerms, revised: RevisedQuote): Change[] {
  const before = shown.terms
  const changes: Change[] = []
  const newTotal = formatInr(revised.agreedPrice)
  if (before.pricingType !== revised.pricingType) {
    changes.push({
      label: 'Pricing',
      before: PRICING[before.pricingType],
      after: PRICING[revised.pricingType],
    })
  }
  if (revised.pricingType === 'FIXED') {
    if (before.pricingType !== 'FIXED' || shown.total !== newTotal) {
      changes.push({ label: 'Price', before: shown.total, after: newTotal })
    }
    if (shown.minutes !== revised.bookedMinutes) {
      changes.push({
        label: 'Length',
        before: formatDuration(shown.minutes),
        after: formatDuration(revised.bookedMinutes),
      })
    }
    return changes
  }

  if (before.pricingType === 'HOURLY' && before.price !== revised.unitPrice) {
    changes.push({
      label: 'Rate',
      before: `${formatInr(before.price)} an hour`,
      after: `${formatInr(revised.unitPrice)} an hour`,
    })
  }
  const minimum = revised.minimumDurationMinutes ?? null
  if (before.pricingType === 'HOURLY' && minimum && before.minimumDurationMinutes !== minimum) {
    changes.push({
      label: 'Shortest booking',
      before: formatDuration(before.minimumDurationMinutes ?? 30),
      after: formatDuration(minimum),
    })
  }
  if (shown.minutes !== revised.bookedMinutes) {
    changes.push({
      label: 'Your booking',
      before: formatDuration(shown.minutes),
      after: formatDuration(revised.bookedMinutes),
    })
  }
  if (shown.total !== newTotal) {
    changes.push({ label: 'Estimated total', before: shown.total, after: newTotal })
  }
  return changes
}
