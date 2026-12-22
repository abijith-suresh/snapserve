import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { type Booking, bookingKeys, isStale } from '@/features/booking/api'
import { discoveryKeys } from '@/features/discovery/api'
import { unwrap } from '@/features/pro/api'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'

export type BookingReview = components['schemas']['BookingReview']
export type MyReview = components['schemas']['MyReview']
type MyReviews = InfiniteData<components['schemas']['PageResponseMyReview']>

/** The most characters a comment or a reply may have, as the API checks. */
export const REVIEW_TEXT_MAX = 1000

export const MY_REVIEWS_PAGE_SIZE = 10

/** Keys include the account, so another account in the same tab never sees this one's data. */
export const reviewKeys = {
  mine: (accountId: string) => ['reviews', accountId, 'mine'] as const,
}

/** The signed-in pro's reviews, unanswered ones first. */
export function useMyReviews({ needsReply = false } = {}) {
  const account = useSignedInAccount()
  return useInfiniteQuery({
    queryKey: [...reviewKeys.mine(account.id), { needsReply }],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/providers/me/reviews', {
          params: { query: { needsReply, page: pageParam, size: MY_REVIEWS_PAGE_SIZE } },
        })
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  })
}

/**
 * The cached list with a booking's review replaced, so an answered one doesn't read "Needs a
 * reply" until the refetch lands. The list of those still waiting loses it instead.
 */
function withReview(
  data: MyReviews,
  bookingId: string,
  review: BookingReview,
  needsReplyOnly: boolean
): MyReviews {
  const had = data.pages.some((page) => page.items.some((item) => item.bookingId === bookingId))
  if (!had) return data
  const drop = needsReplyOnly && Boolean(review.reply)
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      totalItems: drop ? page.totalItems - 1 : page.totalItems,
      items: drop
        ? page.items.filter((item) => item.bookingId !== bookingId)
        : page.items.map((item) => (item.bookingId === bookingId ? { ...item, review } : item)),
    })),
  }
}

/**
 * Sends a review or a reply, then refreshes everything that shows it: the booking, the lists, the
 * pro's public page and ratings. "Someone already did that" refreshes too, so the screen catches up.
 */
function useWriteReview<T>(
  bookingId: string,
  proId: string,
  send: (value: T) => Promise<BookingReview>
) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: bookingKeys.all(account.id) })
    void queryClient.invalidateQueries({ queryKey: reviewKeys.mine(account.id) })
  }
  return useMutation({
    mutationFn: send,
    // Fail at once when offline, keeping the typed text, instead of sending it much later.
    networkMode: 'always',
    onSuccess: (review) => {
      queryClient.setQueryData<Booking>(bookingKeys.one(account.id, bookingId), (booking) =>
        booking ? { ...booking, review, canReview: false, canReply: false } : booking
      )
      for (const needsReply of [false, true]) {
        queryClient.setQueryData<MyReviews>(
          [...reviewKeys.mine(account.id), { needsReply }],
          (data) => data && withReview(data, bookingId, review, needsReply)
        )
      }
      refresh()
      void queryClient.invalidateQueries({ queryKey: discoveryKeys.provider(proId) })
      void queryClient.invalidateQueries({ queryKey: ['discovery', 'search'] })
    },
    onError: (error) => {
      if (isStale(error)) refresh()
    },
  })
}

export function useReviewBooking(bookingId: string, proId: string) {
  return useWriteReview(bookingId, proId, (body: { rating: number; comment: string }) =>
    unwrap(
      api.POST('/api/v1/bookings/{bookingId}/review', {
        params: { path: { bookingId } },
        body: { rating: body.rating, comment: body.comment.trim() || undefined },
      })
    )
  )
}

export function useReplyToReview(bookingId: string, proId: string) {
  return useWriteReview(bookingId, proId, (body: string) =>
    unwrap(
      api.POST('/api/v1/bookings/{bookingId}/review/reply', {
        params: { path: { bookingId } },
        body: { body: body.trim() },
      })
    )
  )
}
