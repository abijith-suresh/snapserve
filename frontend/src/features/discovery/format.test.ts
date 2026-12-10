import { describe, expect, it } from 'vitest'
import { dayLabel, firstName, formatRating, localDate, reviewCount, slotTime } from './format'

const ZONE = 'Asia/Kolkata'

describe('discovery wording', () => {
  it('shows ratings to one decimal and counts reviews', () => {
    expect(formatRating(4.75)).toBe('4.8')
    expect(formatRating(5)).toBe('5.0')
    expect(reviewCount(1)).toBe('1 review')
    expect(reviewCount(1200)).toBe('1,200 reviews')
    expect(firstName('  Asha  Rao ')).toBe('Asha')
  })

  it('shows slot times in the deployment zone', () => {
    // 03:30 UTC is 09:00 in India; 12:30 UTC is 18:00.
    expect(slotTime('2026-12-12T03:30:00Z', ZONE)).toBe('9:00 am')
    expect(slotTime('2026-12-12T12:30:00Z', ZONE)).toBe('6:00 pm')
  })

  it('uses the zone’s calendar date, not UTC’s', () => {
    // 20:00 UTC on the 11th is already the 12th in India.
    expect(localDate(new Date('2026-12-11T20:00:00Z'), ZONE)).toBe('2026-12-12')
  })

  it('names today and tomorrow, then the weekday and date', () => {
    const now = new Date('2026-12-11T20:00:00Z') // Saturday 12 December in India
    expect(dayLabel('2026-12-12', ZONE, now).short).toBe('Today')
    expect(dayLabel('2026-12-13', ZONE, now).short).toBe('Tomorrow')
    expect(dayLabel('2026-12-14', ZONE, now)).toEqual({
      short: 'Mon, 14 Dec',
      long: 'Monday, 14 December',
    })
  })
})
