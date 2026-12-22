import { describe, expect, it } from 'vitest'
import type { RevisedQuote } from './api'
import { describeChanges, type ShownTerms } from './terms-changed'

const shown: ShownTerms = {
  terms: { title: 'Fix a leaking tap', pricingType: 'FIXED', price: 499, durationMinutes: 60 },
  minutes: 60,
  total: '₹499',
}

const unchanged: RevisedQuote = {
  title: 'Fix a leaking tap',
  pricingType: 'FIXED',
  unitPrice: 499,
  currency: 'INR',
  durationMinutes: 60,
  minimumDurationMinutes: null,
  bookedMinutes: 60,
  agreedPrice: 499,
  estimate: false,
}

describe('what a pro’s new terms changed', () => {
  it('always ends with what the booking now comes to, even when that didn’t change', () => {
    expect(describeChanges(shown, { ...unchanged, title: 'Fix any tap' })).toEqual([
      { label: 'Service', before: 'Fix a leaking tap', after: 'Fix any tap' },
      { label: 'Price', after: '₹499' },
    ])
  })

  it('shows the old total next to a new one', () => {
    expect(describeChanges(shown, { ...unchanged, unitPrice: 800, agreedPrice: 800 })).toEqual([
      { label: 'Price', before: '₹499', after: '₹800' },
    ])
  })
})
