import { describe, expect, it } from 'vitest'
import {
  defaultWeek,
  formatTime,
  MESSAGES,
  nextRange,
  summarizeHours,
  toRequest,
  validateWeek,
  weekFrom,
} from './hours'

describe('working hours helpers', () => {
  it('suggests Monday to Saturday, nine to six', () => {
    const { days } = defaultWeek()
    expect(days.map((day) => day.enabled)).toEqual([true, true, true, true, true, true, false])
    expect(days[0]?.ranges).toEqual([{ start: '09:00', end: '18:00' }])
  })

  it('reads the API week into days and back, sending only days that are on', () => {
    const week = weekFrom({
      timeZone: 'Asia/Kolkata',
      bookable: true,
      intervals: [
        { dayOfWeek: 1, start: '09:00', end: '12:00' },
        { dayOfWeek: 1, start: '14:00', end: '18:00' },
        { dayOfWeek: 3, start: '10:00', end: '16:00' },
      ],
    })
    expect(week.days.map((day) => day.enabled)).toEqual([
      true,
      false,
      true,
      false,
      false,
      false,
      false,
    ])
    expect(toRequest(week)).toEqual({
      body: {
        intervals: [
          { dayOfWeek: 1, start: '09:00', end: '12:00' },
          { dayOfWeek: 1, start: '14:00', end: '18:00' },
          { dayOfWeek: 3, start: '10:00', end: '16:00' },
        ],
      },
      sources: [
        { day: 0, range: 0 },
        { day: 0, range: 1 },
        { day: 2, range: 0 },
      ],
    })
  })

  it('rejects inverted and overlapping ranges, but not touching ones', () => {
    const week = defaultWeek()
    const [monday, tuesday, , , , , sunday] = week.days
    if (!monday || !tuesday || !sunday) throw new Error('a week has seven days')
    monday.ranges = [
      { start: '09:00', end: '13:00' },
      { start: '12:30', end: '16:00' },
      { start: '18:00', end: '17:00' },
    ]
    tuesday.ranges = [
      { start: '09:00', end: '12:00' },
      { start: '12:00', end: '15:00' },
    ]
    // A day that is off is not checked.
    sunday.ranges = [{ start: '10:00', end: '09:00' }]

    expect(validateWeek(week)).toEqual([
      { day: 0, range: 2, message: MESSAGES.inverted },
      { day: 0, range: 1, message: MESSAGES.overlap },
    ])
  })

  it('catches a range inside a longer one even with another range between them', () => {
    const week = defaultWeek()
    const monday = week.days[0]
    if (!monday) throw new Error('a week has seven days')
    monday.ranges = [
      { start: '09:00', end: '17:00' },
      { start: '09:30', end: '10:00' },
      { start: '11:00', end: '12:00' },
    ]

    expect(validateWeek(week)).toEqual([
      { day: 0, range: 1, message: MESSAGES.overlap },
      { day: 0, range: 2, message: MESSAGES.overlap },
    ])
  })

  it('offers the next range after the last, and falls back late in the day', () => {
    expect(nextRange([{ start: '09:00', end: '12:00' }])).toEqual({ start: '12:00', end: '14:00' })
    expect(nextRange([{ start: '09:00', end: '22:00' }])).toEqual({ start: '22:00', end: '23:30' })
    expect(nextRange([{ start: '09:00', end: '23:00' }])).toEqual({ start: '09:00', end: '18:00' })
  })

  it('formats times and summarises a week', () => {
    expect(formatTime('00:00')).toBe('12:00 am')
    expect(formatTime('13:30')).toBe('1:30 pm')
    const monToSat = [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      start: '09:00',
      end: '18:00',
    }))
    expect(summarizeHours({ timeZone: 'Asia/Kolkata', bookable: true, intervals: monToSat })).toBe(
      'Mon to Sat, 9:00 am to 6:00 pm'
    )
    expect(summarizeHours({ timeZone: 'Asia/Kolkata', bookable: false, intervals: [] })).toBe(
      'Not set'
    )
  })
})
