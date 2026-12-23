/**
 * The booking flow's choices, kept in the URL with the step, so a reload, a shared link or a detour
 * through login lands on the same place. The address and note stay out of it: they are personal
 * (see draft.ts).
 */
export interface BookState {
  /** The chosen service's id. */
  service: string | null
  /** For hourly work, the chosen length in minutes. */
  duration: number | null
  /** The day being looked at, YYYY-MM-DD in the deployment's zone. */
  date: string | null
  /** The chosen start, as the API's UTC instant. */
  start: string | null
}

export const EMPTY_BOOK_STATE: BookState = {
  service: null,
  duration: null,
  date: null,
  start: null,
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/

/** Reads the state from a query string, dropping anything malformed rather than failing. */
export function parseBookState(params: URLSearchParams): BookState {
  const service = params.get('service')
  const duration = Number(params.get('duration'))
  const date = params.get('date')
  const start = params.get('start')
  return {
    service: service && UUID.test(service) ? service.toLowerCase() : null,
    duration:
      Number.isInteger(duration) && duration >= 30 && duration <= 720 && duration % 30 === 0
        ? duration
        : null,
    date: date && DATE.test(date) ? date : null,
    start: start && INSTANT.test(start) && !Number.isNaN(Date.parse(start)) ? start : null,
  }
}

/** The query string for a state, in a stable order and without empty values. */
export function bookSearch(state: BookState): string {
  const params = new URLSearchParams()
  if (state.service) params.set('service', state.service)
  if (state.duration !== null) params.set('duration', String(state.duration))
  if (state.date) params.set('date', state.date)
  if (state.start) params.set('start', state.start)
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** The flow's steps: service and time, address and note, then check and send. */
export type BookStep = 1 | 2 | 3

export function parseBookStep(params: URLSearchParams): BookStep | null {
  const step = params.get('step')
  return step === '1' ? 1 : step === '2' ? 2 : step === '3' ? 3 : null
}

/** The query string of one step of the flow, without the leading "?". */
export function stepSearch(state: BookState, step: BookStep | null): string {
  const params = new URLSearchParams(bookSearch(state))
  if (step) params.set('step', String(step))
  return params.toString()
}

/** Where the booking flow for a pro starts, optionally with choices already made. */
export function bookPath(proId: string, state: Partial<BookState> = {}): string {
  return `/pros/${proId}/book${bookSearch({ ...EMPTY_BOOK_STATE, ...state })}`
}

/** Two instants are the same moment, however they are written ("…:00Z" or "…:00.000Z"). */
export function sameInstant(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && Date.parse(a) === Date.parse(b)
}
