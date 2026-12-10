import { describe, expect, it } from 'vitest'
import { bookingMinutes, hourlyLengths, quote } from './quote'

const tap = { pricingType: 'FIXED' as const, price: 499, durationMinutes: 60 }
const clean = { pricingType: 'HOURLY' as const, price: 350, minimumDurationMinutes: 120 }

describe('booking quotes', () => {
  it('prices fixed work at its price, not as an estimate', () => {
    expect(quote(tap, 60)).toEqual({
      amount: 499,
      estimate: false,
      total: '₹499',
      breakdown: 'Fixed price',
    })
  })

  it('prices hourly work as rate × hours, as an estimate', () => {
    expect(quote(clean, 150)).toEqual({
      amount: 875,
      estimate: true,
      total: '₹875',
      breakdown: '₹350 an hour × 2 hr 30 min',
    })
  })

  it('rounds half up to the paisa, like the API', () => {
    expect(quote({ pricingType: 'HOURLY', price: 333.33 }, 90).amount).toBe(500)
    expect(quote({ pricingType: 'HOURLY', price: 333.33 }, 30).amount).toBe(166.67)
  })

  it('offers hourly lengths from the minimum to 12 hours in half-hour steps', () => {
    const lengths = hourlyLengths(120)
    expect(lengths[0]).toBe(120)
    expect(lengths[1]).toBe(150)
    expect(lengths.at(-1)).toBe(720)
    expect(lengths).toHaveLength(21)
  })

  it('books fixed work for its length and hourly work for a valid choice, else the minimum', () => {
    expect(bookingMinutes(tap, 180)).toBe(60)
    expect(bookingMinutes(clean, 180)).toBe(180)
    expect(bookingMinutes(clean, 90)).toBe(120)
    expect(bookingMinutes(clean, null)).toBe(120)
  })
})
