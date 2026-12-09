import { describe, expect, it } from 'vitest'
import { homeFor, safeReturnTo } from './homes'

describe('homeFor', () => {
  it('gives each role its own home', () => {
    expect(homeFor('CUSTOMER')).toBe('/bookings')
    expect(homeFor('PROVIDER')).toBe('/pro/dashboard')
    expect(homeFor('ADMIN')).toBe('/admin')
  })
})

describe('safeReturnTo', () => {
  it('keeps same-site paths with their query', () => {
    expect(safeReturnTo('/pros?category=plumbing')).toBe('/pros?category=plumbing')
  })

  it.each([
    null,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login',
    '/signup?returnTo=/x',
  ])('rejects %s', (value) => {
    expect(safeReturnTo(value)).toBeNull()
  })
})
