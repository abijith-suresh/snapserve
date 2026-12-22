/**
 * Search filters live in the URL, so a search can be shared, bookmarked and walked through with
 * back and forward. Defaults are left out of the URL to keep links short.
 *
 * `/pros?category=plumbing&city=kochi&q=tap&sort=rating&page=2`
 */

export type Sort = 'RECOMMENDED' | 'RATING' | 'REVIEWS' | 'PRICE_LOW' | 'PRICE_HIGH'

/** URL spelling of each sort; the default has none. */
const SORT_PARAMS: Record<Sort, string | null> = {
  RECOMMENDED: null,
  RATING: 'rating',
  REVIEWS: 'reviews',
  PRICE_LOW: 'price-low',
  PRICE_HIGH: 'price-high',
}

export const SORT_OPTIONS: { value: Sort; label: string }[] = [
  { value: 'RECOMMENDED', label: 'Recommended' },
  { value: 'RATING', label: 'Highest rated' },
  { value: 'REVIEWS', label: 'Most reviewed' },
  { value: 'PRICE_LOW', label: 'Price: low to high' },
  { value: 'PRICE_HIGH', label: 'Price: high to low' },
]

/** Matches the API's limit; longer keywords are cut rather than refused. */
export const MAX_QUERY_LENGTH = 100

export const PAGE_SIZE = 12

export interface SearchState {
  category: string | null
  city: string | null
  q: string
  sort: Sort
  /** From 1, as people count pages. The API counts from 0. */
  page: number
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

function slug(value: string | null): string | null {
  return value && SLUG.test(value) ? value : null
}

/** Reads the URL leniently: anything malformed falls back to its default. */
export function readSearch(params: URLSearchParams): SearchState {
  const sortParam = params.get('sort')
  const sort =
    (Object.entries(SORT_PARAMS).find(([, value]) => value !== null && value === sortParam)?.[0] as
      | Sort
      | undefined) ?? 'RECOMMENDED'
  const page = Number(params.get('page'))
  return {
    category: slug(params.get('category')),
    city: slug(params.get('city')),
    q: (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH),
    sort,
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
  }
}

export function writeSearch(state: SearchState): URLSearchParams {
  const params = new URLSearchParams()
  if (state.category) params.set('category', state.category)
  if (state.city) params.set('city', state.city)
  const q = state.q.trim()
  if (q) params.set('q', q)
  const sort = SORT_PARAMS[state.sort]
  if (sort) params.set('sort', sort)
  if (state.page > 1) params.set('page', String(state.page))
  return params
}

/** The search after a change. Any change but the page itself starts again from page 1. */
export function changeSearch(state: SearchState, change: Partial<SearchState>): SearchState {
  return { ...state, page: 1, ...change }
}

/** A link to the search after a change. */
export function searchHref(state: SearchState, change: Partial<SearchState> = {}): string {
  const query = writeSearch(changeSearch(state, change)).toString()
  return query ? `/pros?${query}` : '/pros'
}

export function hasFilters(state: SearchState): boolean {
  return state.category !== null || state.city !== null || state.q !== ''
}
