import { formatDuration, formatInr } from '@/features/pro/format'

/** The longest job a customer can book, matching the API. */
export const MAX_BOOKING_MINUTES = 12 * 60
const STEP_MINUTES = 30

export interface QuotableOffering {
  pricingType: 'FIXED' | 'HOURLY'
  price: number
  durationMinutes?: number | null
  minimumDurationMinutes?: number | null
}

/** Lengths a customer can choose for hourly work: the minimum, then 30-minute steps to 12 hours. */
export function hourlyLengths(minimumMinutes: number): number[] {
  const lengths: number[] = []
  for (let minutes = minimumMinutes; minutes <= MAX_BOOKING_MINUTES; minutes += STEP_MINUTES) {
    lengths.push(minutes)
  }
  return lengths
}

/** The length a booking would block: the fixed duration, or the chosen (else minimum) hours. */
export function bookingMinutes(offering: QuotableOffering, chosen: number | null): number {
  if (offering.pricingType === 'FIXED') return offering.durationMinutes ?? STEP_MINUTES
  const minimum = offering.minimumDurationMinutes ?? STEP_MINUTES
  return chosen !== null && hourlyLengths(minimum).includes(chosen) ? chosen : minimum
}

export interface Quote {
  /** What the customer pays: the fixed price, or rate × hours rounded to the paisa. */
  amount: number
  /** True for hourly work: the final bill depends on the time actually taken. */
  estimate: boolean
  /** "₹499", or "₹875". */
  total: string
  /** How the total is made up: "Fixed price", or "₹350 an hour × 2 hr 30 min". */
  breakdown: string
}

/** The price shown before booking. Rounds the way the API does: half up, to the paisa. */
export function quote(offering: QuotableOffering, minutes: number): Quote {
  if (offering.pricingType === 'FIXED') {
    return {
      amount: offering.price,
      estimate: false,
      total: formatInr(offering.price),
      breakdown: 'Fixed price',
    }
  }
  // In whole paise, so 333.33 × 1.5 hours is exactly 49999.5 paise and rounds up to ₹500.
  const ratePaise = Math.round(offering.price * 100)
  const amount = Math.round((ratePaise * minutes) / 60) / 100
  return {
    amount,
    estimate: true,
    total: formatInr(amount),
    breakdown: `${formatInr(offering.price)} an hour × ${formatDuration(minutes)}`,
  }
}
