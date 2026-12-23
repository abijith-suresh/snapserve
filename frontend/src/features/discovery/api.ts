import { keepPreviousData, queryOptions, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { unwrap } from '@/features/pro/api'
import { api } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'
import { PAGE_SIZE, type SearchState } from './search-state'

export type ProviderCard = components['schemas']['ProviderCard']
export type PublicProvider = components['schemas']['PublicProvider']
export type PublicOffering = components['schemas']['PublicOffering']
export type RatingSummary = components['schemas']['RatingSummary']
export type Review = components['schemas']['Review']
export type ProviderSlots = components['schemas']['ProviderSlots']

export const REVIEWS_PAGE_SIZE = 5

export const discoveryKeys = {
  search: (state: SearchState) => ['discovery', 'search', state] as const,
  provider: (id: string) => ['discovery', 'provider', id] as const,
  slots: (id: string, minutes: number) => ['discovery', 'provider', id, 'slots', minutes] as const,
  reviews: (id: string) => ['discovery', 'provider', id, 'reviews'] as const,
}

/**
 * One page of pros, with the search that found them: while the next one loads, the previous page
 * stays on screen and is still described by its own filters.
 */
export function searchQuery(state: SearchState) {
  return queryOptions({
    queryKey: discoveryKeys.search(state),
    queryFn: async () => {
      const results = await unwrap(
        api.GET('/api/v1/providers', {
          params: {
            query: {
              category: state.category ?? undefined,
              city: state.city ?? undefined,
              q: state.q || undefined,
              sort: state.sort,
              page: state.page - 1,
              size: PAGE_SIZE,
            },
          },
        })
      )
      return { ...results, search: state }
    },
  })
}

export function useProviderSearch(state: SearchState) {
  return useQuery({ ...searchQuery(state), placeholderData: keepPreviousData })
}

export function providerQuery(id: string) {
  return queryOptions({
    queryKey: discoveryKeys.provider(id),
    queryFn: () =>
      unwrap(api.GET('/api/v1/providers/{providerId}', { params: { path: { providerId: id } } })),
  })
}

export function useProvider(id: string) {
  return useQuery(providerQuery(id))
}

/** Free start times change as others book, so they are refetched every minute while shown. */
export function useProviderSlots(id: string, durationMinutes: number | null) {
  return useQuery({
    queryKey: discoveryKeys.slots(id, durationMinutes ?? 0),
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/providers/{providerId}/slots', {
          params: { path: { providerId: id }, query: { durationMinutes: durationMinutes ?? 0 } },
        })
      ),
    enabled: durationMinutes !== null,
    staleTime: 60_000,
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  })
}

export function useProviderReviews(id: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: discoveryKeys.reviews(id),
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/providers/{providerId}/reviews', {
          params: {
            path: { providerId: id },
            query: { page: pageParam, size: REVIEWS_PAGE_SIZE },
          },
        })
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    enabled,
  })
}
