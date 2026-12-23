import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, unwrap } from '@/features/pro/api'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api, isProblem } from '@/shared/api/client'
import type { components, operations } from '@/shared/api/generated/schema'

export type AdminOverview = components['schemas']['AdminOverview']
export type AdminPro = components['schemas']['AdminPro']
export type AdminAccount = components['schemas']['AdminAccount']
export type AdminReview = components['schemas']['AdminReview']
export type AdminCategory = components['schemas']['AdminCategory']
export type AdminCity = components['schemas']['AdminCity']
export type AccountFilters = Omit<
  NonNullable<operations['listAdminAccounts']['parameters']['query']>,
  'page' | 'size'
>
export type ReviewVisibility = NonNullable<
  NonNullable<operations['listAdminReviews']['parameters']['query']>['visibility']
>

/** Keys include the account, so another account in the same tab never sees this one's data. */
export const adminKeys = {
  all: (accountId: string) => ['admin', accountId] as const,
}

function useAdminKey(...parts: unknown[]) {
  const account = useSignedInAccount()
  return [...adminKeys.all(account.id), ...parts]
}

export function useOverview() {
  return useQuery({
    queryKey: useAdminKey('overview'),
    queryFn: () => unwrap(api.GET('/api/v1/admin/overview')),
  })
}

/** Lists keep the page on screen while the next one loads. Pages count from 1 here. */
export function useAdminPros(page: number) {
  return useQuery({
    queryKey: useAdminKey('pros', page),
    queryFn: () => unwrap(api.GET('/api/v1/admin/pros', { params: { query: { page: page - 1 } } })),
    placeholderData: keepPreviousData,
  })
}

export function useAdminAccounts(filters: AccountFilters, page: number) {
  return useQuery({
    queryKey: useAdminKey('accounts', filters, page),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/accounts', { params: { query: { ...filters, page: page - 1 } } })
      ),
    placeholderData: keepPreviousData,
  })
}

export function useAdminReviews(visibility: ReviewVisibility, page: number) {
  return useQuery({
    queryKey: useAdminKey('reviews', visibility, page),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/reviews', { params: { query: { visibility, page: page - 1 } } })
      ),
    placeholderData: keepPreviousData,
  })
}

export function useAdminCategories() {
  return useQuery({
    queryKey: useAdminKey('categories'),
    queryFn: () => unwrap(api.GET('/api/v1/admin/categories')),
  })
}

export function useAdminCities() {
  return useQuery({
    queryKey: useAdminKey('cities'),
    queryFn: () => unwrap(api.GET('/api/v1/admin/cities')),
  })
}

/** For calls that answer 201, 204 or a body: resolves on success, throws the API's problem. */
export async function send(call: Promise<{ error?: unknown; response: Response }>): Promise<void> {
  const { error, response } = await call
  if (!response.ok) throw new ApiError(response.status, error)
}

export const approve = (providerId: string) =>
  send(api.PUT('/api/v1/admin/pros/{providerId}/approval', { params: { path: { providerId } } }))

export const sendBack = (providerId: string, reason: string) =>
  send(
    api.POST('/api/v1/admin/pros/{providerId}/send-back', {
      params: { path: { providerId } },
      body: { reason },
    })
  )

export const suspension = (accountId: string, suspend: boolean) => {
  const params = { path: { accountId } }
  return send(
    suspend
      ? api.PUT('/api/v1/admin/accounts/{accountId}/suspension', { params })
      : api.DELETE('/api/v1/admin/accounts/{accountId}/suspension', { params })
  )
}

export const reviewHidden = (reviewId: string, hide: boolean) => {
  const params = { path: { reviewId } }
  return send(
    hide
      ? api.PUT('/api/v1/admin/reviews/{reviewId}/hidden', { params })
      : api.DELETE('/api/v1/admin/reviews/{reviewId}/hidden', { params })
  )
}

/**
 * A change made from the console. Whether it worked or not, everything it may have altered is
 * refetched: the console's own lists, what customers see (search, pro pages, bookings and the
 * catalog) and the pro's list of reviews.
 */
export function useAdminAction<Input = void>(action: (input: Input) => Promise<void>) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: action,
    // Fail at once when offline, rather than sending the change whenever the connection returns.
    networkMode: 'always',
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['discovery'] })
      void queryClient.invalidateQueries({ queryKey: ['catalog'] })
      // Hiding a review changes the pro's own list and the review shown on its booking.
      void queryClient.invalidateQueries({ queryKey: ['reviews'] })
      void queryClient.invalidateQueries({ queryKey: ['bookings'] })
      return queryClient.invalidateQueries({ queryKey: adminKeys.all(account.id) })
    },
  })
}

/** What a failed change should say. */
export function failureMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return 'SnapServe couldn’t be reached. Check your connection and try again.'
  }
  if (error.status < 500 && isProblem(error.problem)) return error.problem.detail
  return 'Something went wrong on our side. Try again in a moment.'
}

export function fieldErrorOf(error: unknown, field: string): string | undefined {
  if (!(error instanceof ApiError) || !isProblem(error.problem)) return undefined
  return error.problem.fieldErrors?.[field]
}
