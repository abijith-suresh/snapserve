/** Money and duration wording shared by the pro's screens and, later, the customer's. */

const RUPEES = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})
const RUPEES_AND_PAISE = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** "₹1,499" for whole rupees, "₹1,499.50" otherwise. Amounts are INR throughout v1. */
export function formatInr(amount: number): string {
  return Number.isInteger(amount) ? RUPEES.format(amount) : RUPEES_AND_PAISE.format(amount)
}

/** 30 -> "30 min", 60 -> "1 hour", 90 -> "1 hr 30 min", 120 -> "2 hours". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  if (rest === 0) return hours === 1 ? '1 hour' : `${hours} hours`
  return `${hours} hr ${rest} min`
}

/** Durations a pro can choose: 30-minute steps to 8 hours, then whole hours to 12. */
export const DURATION_OPTIONS: number[] = [
  ...Array.from({ length: 16 }, (_, index) => (index + 1) * 30),
  ...[9, 10, 11, 12].map((hours) => hours * 60),
]

/**
 * A typed price as a number, tolerating Indian digit grouping and a rupee sign ("₹1,499.50").
 * NaN when it isn't an amount with at most two decimals.
 */
export function parsePrice(value: string): number {
  const cleaned = value.replace(/[₹,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN
  return Number(cleaned)
}

export interface PricedOffering {
  pricingType: 'FIXED' | 'HOURLY'
  price: number
  durationMinutes?: number | null
  minimumDurationMinutes?: number | null
}

/**
 * How a price reads to customers: the amount, its unit, and one line of detail. Hourly work shows
 * the estimate for the minimum booking, since that's what the customer will see first.
 */
export function describePrice(offering: PricedOffering): {
  amount: string
  unit: string
  detail: string | null
} {
  if (offering.pricingType === 'FIXED') {
    return {
      amount: formatInr(offering.price),
      unit: 'fixed price',
      detail: offering.durationMinutes
        ? `Takes about ${formatDuration(offering.durationMinutes)}`
        : null,
    }
  }
  const minimum = offering.minimumDurationMinutes
  return {
    amount: formatInr(offering.price),
    unit: 'per hour',
    detail: minimum
      ? `At least ${formatDuration(minimum)}, from ${formatInr((offering.price * minimum) / 60)}`
      : null,
  }
}
