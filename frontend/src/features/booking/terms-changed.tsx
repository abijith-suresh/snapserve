import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDuration, formatInr } from '@/features/pro/format'
import type { RevisedQuote } from './api'
import type { QuotableOffering } from './quote'

/** What the customer's page showed when they sent the request. */
export interface ShownTerms {
  terms: QuotableOffering & { title: string }
  minutes: number
  total: string
}

interface Change {
  label: string
  /** Absent when the value didn't change and is shown for reference. */
  before?: string
  after: string
}

/**
 * The pro changed the service between the page loading and the request: what changed, and one
 * button to book on the new terms. The button names the price the page shows now.
 */
export function TermsChanged({
  name,
  shown,
  revised,
  total,
  estimate,
  time,
  formId,
}: {
  name: string
  shown: ShownTerms
  revised: RevisedQuote
  /** The price as the page now shows it, for the length now chosen. */
  total: string
  estimate: boolean
  /** Whether the chosen start is still free for the job as it is now, once that is known. */
  time: keyof typeof KEPT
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
      <dl className="mt-2 grid gap-1">
        {changes.map((change) => (
          <div key={change.label} className="flex flex-wrap gap-x-2">
            <dt>{change.label}:</dt>
            <dd className="tabular-nums">
              {change.before !== undefined ? (
                <>
                  <span className="line-through decoration-2 opacity-80">{change.before}</span>
                  <span aria-hidden="true"> → </span>
                  <span className="sr-only">, now </span>
                </>
              ) : null}
              <span className="font-semibold">{change.after}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-foreground/80">{KEPT[time]}</p>
      <Button type="submit" form={formId} className="mt-3 w-full" disabled={time === 'checking'}>
        Book at {total}
        {estimate ? ' (estimate)' : ''}
      </Button>
    </div>
  )
}

const KEPT = {
  kept: 'Your time, address and note are kept. Book again to agree to the new terms.',
  checking: 'Your address and note are kept. Checking that your time still works…',
  gone: 'Your address and note are kept, but the time you picked is no longer free. Choose another time, then book.',
}

const PRICING = { FIXED: 'Fixed price', HOURLY: 'Hourly rate' } as const

/** What changed, then always the total the booking now comes to. */
export function describeChanges(shown: ShownTerms, revised: RevisedQuote): Change[] {
  const before = shown.terms
  const changes: Change[] = []
  const newTotal = formatInr(revised.agreedPrice)
  const changed = (label: string, from: string, to: string) => {
    if (from !== to) changes.push({ label, before: from, after: to })
  }

  changed('Service', before.title, revised.title)
  changed('Pricing', PRICING[before.pricingType], PRICING[revised.pricingType])
  if (before.pricingType === 'HOURLY' && revised.pricingType === 'HOURLY') {
    changed('Rate', `${formatInr(before.price)} an hour`, `${formatInr(revised.unitPrice)} an hour`)
    changed(
      'Shortest booking',
      formatDuration(before.minimumDurationMinutes ?? 30),
      formatDuration(revised.minimumDurationMinutes ?? 30)
    )
  }
  changed(
    revised.pricingType === 'FIXED' ? 'Length' : 'Your booking',
    formatDuration(shown.minutes),
    formatDuration(revised.bookedMinutes)
  )
  const totalLabel = revised.estimate ? 'Estimated total' : 'Price'
  changes.push(
    shown.total === newTotal
      ? { label: totalLabel, after: newTotal }
      : { label: totalLabel, before: shown.total, after: newTotal }
  )
  return changes
}
