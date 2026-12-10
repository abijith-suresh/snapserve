import { describe, expect, it } from 'vitest'
import { describePrice, formatDuration, formatInr, parsePrice } from './format'

describe('formatInr', () => {
  it('uses Indian digit grouping and drops paise only for whole rupees', () => {
    expect(formatInr(499)).toBe('₹499')
    expect(formatInr(125000)).toBe('₹1,25,000')
    expect(formatInr(350.5)).toBe('₹350.50')
  })
})

describe('formatDuration', () => {
  it('reads naturally', () => {
    expect(formatDuration(30)).toBe('30 min')
    expect(formatDuration(60)).toBe('1 hour')
    expect(formatDuration(90)).toBe('1 hr 30 min')
    expect(formatDuration(240)).toBe('4 hours')
  })
})

describe('parsePrice', () => {
  it('accepts grouping and a rupee sign, and at most two decimals', () => {
    expect(parsePrice('₹1,499.50')).toBe(1499.5)
    expect(parsePrice(' 499 ')).toBe(499)
    expect(parsePrice('49.999')).toBeNaN()
    expect(parsePrice('-5')).toBeNaN()
    expect(parsePrice('')).toBeNaN()
  })
})

describe('describePrice', () => {
  it('describes a fixed price with its duration', () => {
    expect(describePrice({ pricingType: 'FIXED', price: 1499, durationMinutes: 120 })).toEqual({
      amount: '₹1,499',
      unit: 'fixed price',
      detail: 'Takes about 2 hours',
    })
  })

  it('describes an hourly rate with the minimum booking’s estimate', () => {
    expect(
      describePrice({ pricingType: 'HOURLY', price: 350, minimumDurationMinutes: 90 })
    ).toEqual({ amount: '₹350', unit: 'per hour', detail: 'At least 1 hr 30 min, from ₹525' })
  })
})
