import { formatDuration, formatInr } from '@/features/pro/format'
import type { RevisedQuote } from './api'
import type { QuotableOffering, Quote } from './quote'

/** What the customer's page showed when they sent the request. */
export interface ShownTerms {
  terms: QuotableOffering & { title: string }
  minutes: number
  total: string
}

export interface Change {
  label: string
  /** Absent when the value didn't change and is shown for reference. */
  before?: string
  after: string
}

type Offering = ShownTerms['terms'] & { currency: string }

/** The page's own live terms, in the shape the server revises them in. */
export function termsNow(offering: Offering, minutes: number, price: Quote): RevisedQuote {
  return {
    title: offering.title,
    pricingType: offering.pricingType,
    unitPrice: offering.price,
    currency: offering.currency,
    durationMinutes: offering.durationMinutes ?? null,
    minimumDurationMinutes: offering.minimumDurationMinutes ?? null,
    bookedMinutes: minutes,
    agreedPrice: price.amount,
    estimate: price.estimate,
  }
}

/** Whether the offering still has these terms, whether shown before or quoted by the server. */
export function sameTerms(
  offering: Offering,
  terms: ShownTerms['terms'] | RevisedQuote | undefined
) {
  if (!terms) return false
  return (
    offering.title === terms.title &&
    offering.pricingType === terms.pricingType &&
    offering.price === ('unitPrice' in terms ? terms.unitPrice : terms.price) &&
    (offering.durationMinutes ?? null) === (terms.durationMinutes ?? null) &&
    (offering.minimumDurationMinutes ?? null) === (terms.minimumDurationMinutes ?? null)
  )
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

const KIND: Record<string, string> = {
  Service: 'name',
  Pricing: 'price',
  Rate: 'price',
  'Shortest booking': 'length',
  Length: 'length',
  'Your booking': 'length',
  Price: 'price',
  'Estimated total': 'price',
}

/** One sentence naming what the pro changed, for the alert above the details. */
export function changeSummary(changes: Change[]): string {
  const kinds = new Set(
    changes.filter((change) => change.before !== undefined).map((change) => KIND[change.label])
  )
  const named = ['name', 'price', 'length'].filter((kind) => kinds.has(kind))
  const list = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}` : named[0]
  return list
    ? `This service’s ${list} changed. Check the details before you send.`
    : 'This service changed. Check the details before you send.'
}
