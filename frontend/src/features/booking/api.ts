import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { discoveryKeys } from '@/features/discovery/api'
import { ApiError, unwrap } from '@/features/pro/api'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'

export type Booking = components['schemas']['Booking']
export type BookingStatus = Booking['status']
export type BookingAction = Booking['actions'][number]
export type BookingGroup = 'REQUESTED' | 'UPCOMING' | 'TO_COMPLETE' | 'PAST'
/** Which side of the booking is looking at it. */
export type BookingViewer = 'CUSTOMER' | 'PROVIDER'
export type CreateBookingRequest = components['schemas']['CreateBookingRequest']
export type SavedAddress = components['schemas']['SavedAddress']
export type RevisedQuote = components['schemas']['RevisedQuote']

/** The revised quote a 409 carries when the pro changed the service; null for other answers. */
export function revisedQuoteOf(error: unknown): RevisedQuote | null {
  if (typeof error !== 'object' || error === null || !('revisedQuote' in error)) return null
  return (error as { revisedQuote?: RevisedQuote | null }).revisedQuote ?? null
}

export const BOOKINGS_PAGE_SIZE = 10

/**
 * How often open booking screens are refetched, for what the other side did and what time brought.
 * TanStack Query only does so while the tab is visible.
 */
export const BOOKING_REFRESH_MS = 30_000

/** Statuses a booking never leaves, so there is nothing more to watch for. */
const FINAL: ReadonlySet<BookingStatus> = new Set(['DECLINED', 'CANCELLED', 'EXPIRED', 'COMPLETED'])

/** Keys include the account, so another account in the same tab never sees this one's data. */
export const bookingKeys = {
  all: (accountId: string) => ['bookings', accountId] as const,
  list: (accountId: string) => ['bookings', accountId, 'list'] as const,
  one: (accountId: string, id: string) => ['bookings', accountId, 'one', id] as const,
  address: (accountId: string) => ['bookings', accountId, 'saved-address'] as const,
}

export function requestBooking(body: CreateBookingRequest) {
  return api.POST('/api/v1/bookings', { body })
}

/** The customer's saved address, to prefill the booking form. */
export function useSavedAddress() {
  const account = useSignedInAccount()
  return useQuery({
    queryKey: bookingKeys.address(account.id),
    queryFn: () => unwrap(api.GET('/api/v1/me/address')),
    enabled: account.role === 'CUSTOMER',
    staleTime: Number.POSITIVE_INFINITY,
  })
}

export function useBooking(id: string) {
  const account = useSignedInAccount()
  return useQuery({
    queryKey: bookingKeys.one(account.id, id),
    queryFn: () =>
      unwrap(api.GET('/api/v1/bookings/{bookingId}', { params: { path: { bookingId: id } } })),
    staleTime: 0,
    refetchInterval: (query) =>
      query.state.data && FINAL.has(query.state.data.status) ? false : BOOKING_REFRESH_MS,
  })
}

/** One group of the signed-in account's bookings, a page at a time. */
export function useBookingGroup(group: BookingGroup) {
  const account = useSignedInAccount()
  return useInfiniteQuery({
    queryKey: [...bookingKeys.list(account.id), group],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/bookings', {
          params: { query: { group, page: pageParam, size: BOOKINGS_PAGE_SIZE } },
        })
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    staleTime: 0,
    refetchInterval: BOOKING_REFRESH_MS,
  })
}

/** How many bookings are open. Filed under the lists, so whatever refreshes them refreshes it. */
export function useBookingCounts() {
  const account = useSignedInAccount()
  return useQuery({
    queryKey: [...bookingKeys.list(account.id), 'counts'],
    queryFn: () => unwrap(api.GET('/api/v1/bookings/counts')),
    staleTime: 0,
    refetchInterval: BOOKING_REFRESH_MS,
  })
}

export type BookingChange =
  | { action: 'ACCEPT' }
  | { action: 'COMPLETE' }
  | { action: 'DECLINE'; note: string }
  | { action: 'CANCEL'; reason: string; expectedStatus: BookingStatus }

function send(id: string, change: BookingChange) {
  const params = { path: { bookingId: id } }
  switch (change.action) {
    case 'ACCEPT':
      return api.POST('/api/v1/bookings/{bookingId}/accept', { params })
    case 'COMPLETE':
      return api.POST('/api/v1/bookings/{bookingId}/complete', { params })
    case 'DECLINE':
      return api.POST('/api/v1/bookings/{bookingId}/decline', {
        params,
        body: { note: change.note.trim() || undefined },
      })
    case 'CANCEL':
      return api.POST('/api/v1/bookings/{bookingId}/cancel', {
        params,
        body: { reason: change.reason.trim() || undefined, expectedStatus: change.expectedStatus },
      })
  }
}

/** Whether the booking turned out to have moved on, so what's on screen is out of date. */
export function isStale(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 409 || error.status === 404)
}

/**
 * Accepts, declines, cancels or completes a booking. Success and "someone else got there first"
 * both refresh every booking query, so lists, counts and the detail agree. The refresh isn't
 * awaited: the caller can close its dialog and place focus before the card moves away.
 */
export function useChangeBooking(id: string) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: bookingKeys.all(account.id) })
  }
  return useMutation({
    mutationFn: (change: BookingChange) => unwrap(send(id, change)),
    // Fail at once when offline. The default would hold the request and send it whenever the
    // connection came back, long after the person had given up on it.
    networkMode: 'always',
    onSuccess: (booking, change) => {
      queryClient.setQueryData(bookingKeys.one(account.id, id), booking)
      refresh()
      // The time is free again, so the pro's slots are out of date.
      if (change.action === 'CANCEL' || change.action === 'DECLINE') {
        void queryClient.invalidateQueries({
          queryKey: discoveryKeys.provider(booking.pro.id),
        })
      }
    },
    onError: (error) => {
      if (isStale(error)) refresh()
    },
  })
}
