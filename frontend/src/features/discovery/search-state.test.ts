import { describe, expect, it } from 'vitest'
import { pageWindow } from './pagination'
import { changeSearch, readSearch, searchHref, writeSearch } from './search-state'

const read = (query: string) => readSearch(new URLSearchParams(query))

describe('search state in the URL', () => {
  it('reads every filter', () => {
    expect(read('category=plumbing&city=kochi&q=+leaking+tap+&sort=price-low&page=3')).toEqual({
      category: 'plumbing',
      city: 'kochi',
      q: 'leaking tap',
      sort: 'PRICE_LOW',
      page: 3,
    })
  })

  it('falls back to defaults for anything malformed', () => {
    expect(read('category=Not%20a%20slug&city=&sort=CHEAPEST&page=-2')).toEqual({
      category: null,
      city: null,
      q: '',
      sort: 'RECOMMENDED',
      page: 1,
    })
    expect(read('page=1.5').page).toBe(1)
    expect(read(`q=${'x'.repeat(150)}`).q).toHaveLength(100)
  })

  it('leaves defaults out of the URL and round-trips the rest', () => {
    expect(writeSearch(read('')).toString()).toBe('')
    const query = 'category=cleaning&city=pune&q=deep+clean&sort=reviews&page=2'
    expect(writeSearch(read(query)).toString()).toBe(query)
  })

  it('starts again from page 1 on any change but the page', () => {
    const state = read('city=kochi&page=4')
    expect(changeSearch(state, { sort: 'RATING' }).page).toBe(1)
    expect(changeSearch(state, { page: 5 }).page).toBe(5)
    expect(searchHref(state, { city: null })).toBe('/pros')
    expect(searchHref(state, { page: 2 })).toBe('/pros?city=kochi&page=2')
  })
})

describe('page numbers', () => {
  it('lists every page when there are few', () => {
    expect(pageWindow(2, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('keeps the ends and the neighbours, with gaps between', () => {
    expect(pageWindow(6, 12)).toEqual([1, null, 5, 6, 7, null, 12])
    expect(pageWindow(1, 12)).toEqual([1, 2, 3, 4, null, 12])
    expect(pageWindow(12, 12)).toEqual([1, null, 9, 10, 11, 12])
  })
})
