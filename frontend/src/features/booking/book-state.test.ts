import { describe, expect, it } from 'vitest'
import {
  bookPath,
  bookSearch,
  parseBookState,
  parseBookStep,
  sameInstant,
  stepSearch,
} from './book-state'

const SERVICE = '30000000-0000-4000-8000-000000000002'

describe('booking flow URL state', () => {
  it('round-trips every choice', () => {
    const state = {
      service: SERVICE,
      duration: 150,
      date: '2026-12-15',
      start: '2026-12-15T04:30:00Z',
    }
    expect(parseBookState(new URLSearchParams(bookSearch(state)))).toEqual(state)
  })

  it('drops malformed values instead of failing', () => {
    expect(
      parseBookState(new URLSearchParams('service=nope&duration=45&date=15-12-2026&start=tomorrow'))
    ).toEqual({ service: null, duration: null, date: null, start: null })
    expect(parseBookState(new URLSearchParams('duration=750')).duration).toBeNull()
  })

  it('builds the path into the flow, leaving out what isn’t chosen', () => {
    expect(bookPath('p1')).toBe('/pros/p1/book')
    expect(bookPath('p1', { service: SERVICE })).toBe(`/pros/p1/book?service=${SERVICE}`)
  })

  it('keeps the step beside the choices, and ignores one that doesn’t exist', () => {
    const state = parseBookState(new URLSearchParams(`service=${SERVICE}`))
    expect(stepSearch(state, 2)).toBe(`service=${SERVICE}&step=2`)
    expect(parseBookStep(new URLSearchParams(stepSearch(state, 3)))).toBe(3)
    expect(parseBookStep(new URLSearchParams('step=4'))).toBeNull()
  })

  it('compares instants by moment, not by spelling', () => {
    expect(sameInstant('2026-12-15T04:30:00Z', '2026-12-15T04:30:00.000Z')).toBe(true)
    expect(sameInstant('2026-12-15T04:30:00Z', null)).toBe(false)
  })
})
