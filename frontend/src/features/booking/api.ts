import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { unwrap } from '@/features/pro/api'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'

export type Booking = components['schemas']['Booking']
export type BookingStatus = Booking['status']
export type CreateBookingRequest = components['schemas']['CreateBookingRequest']
export type SavedAddress = components['schemas']['SavedAddress']
export type RevisedQuote = components['schemas']['RevisedQuote']

/** The revised quote a 409 carries when the pro changed the service; null for other answers. */
export function revisedQuoteOf(error: unknown): RevisedQuote | null {
  if (typeof error !== 'object' || error === null || !('revisedQuote' in error)) return null
  return (error as { revisedQuote?: RevisedQuote | null }).revisedQuote ?? null
}

export const BOOKINGS_PAGE_SIZE = 10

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
  })
}

/** The signed-in account's bookings, latest start first, a page at a time. */
export function useMyBookings() {
  const account = useSignedInAccount()
  return useInfiniteQuery({
    queryKey: bookingKeys.list(account.id),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/bookings', {
          params: { query: { page: pageParam, size: BOOKINGS_PAGE_SIZE } },
        })
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  })
}
