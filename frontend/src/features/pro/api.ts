import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api, isProblem } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'
import { useSession } from '@/shared/api/session'

export type Category = components['schemas']['Category']
export type City = components['schemas']['City']
export type ProviderProfile = components['schemas']['ProviderProfile']
export type ProviderProfileRequest = components['schemas']['ProviderProfileRequest']
export type Offering = components['schemas']['Offering']
export type CreateOfferingRequest = components['schemas']['CreateOfferingRequest']
export type UpdateOfferingRequest = components['schemas']['UpdateOfferingRequest']
export type WorkingHours = components['schemas']['WorkingHours']
export type WorkingHoursRequest = components['schemas']['WorkingHoursRequest']

/** The API answered with an error status; `problem` is its problem+json body, if any. */
export class ApiError extends Error {
  readonly status: number
  readonly problem: unknown

  constructor(status: number, problem: unknown) {
    super(`API request failed with ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.problem = problem
  }
}

export async function unwrap<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>
): Promise<T> {
  const { data, error, response } = await call
  if (data === undefined) throw new ApiError(response.status, error)
  return data
}

/**
 * An admin can change the catalog at any time, so it goes stale after a minute and is then
 * refetched when the window regains focus or a page using it opens.
 */
const CATALOG_STALE_TIME = 60 * 1000

/** Field errors that can mean the page offered a category or city that has since been retired. */
const CATALOG_FIELDS = ['category', 'categoryId', 'city', 'cityIds']

/** Given an API problem, refetches the catalog if the problem rejects something chosen from it. */
export function useRefreshCatalogOnRejection() {
  const queryClient = useQueryClient()
  return useCallback(
    (problem: unknown) => {
      if (isProblem(problem) && CATALOG_FIELDS.some((field) => problem.fieldErrors?.[field])) {
        void queryClient.invalidateQueries({ queryKey: ['catalog'] })
      }
    },
    [queryClient]
  )
}

export const categoriesQuery = queryOptions({
  queryKey: ['catalog', 'categories'],
  queryFn: () => unwrap(api.GET('/api/v1/categories')),
  staleTime: CATALOG_STALE_TIME,
})

export const citiesQuery = queryOptions({
  queryKey: ['catalog', 'cities'],
  queryFn: () => unwrap(api.GET('/api/v1/cities')),
  staleTime: CATALOG_STALE_TIME,
})

export function useCategories() {
  return useQuery(categoriesQuery)
}

export function useCities() {
  return useQuery(citiesQuery)
}

/** Keys include the account, so another account in the same tab never sees this one's data. */
export const proKeys = {
  profile: (accountId: string) => ['pro', accountId, 'profile'] as const,
  offerings: (accountId: string) => ['pro', accountId, 'offerings'] as const,
  hours: (accountId: string) => ['pro', accountId, 'working-hours'] as const,
}

export function profileQuery(accountId: string) {
  return queryOptions({
    queryKey: proKeys.profile(accountId),
    queryFn: () => unwrap(api.GET('/api/v1/providers/me/profile')),
  })
}

export function useMyProfile() {
  const account = useSignedInAccount()
  return useQuery(profileQuery(account.id))
}

/** Where the signed-in pro is with set-up; `complete` for everyone who isn't a pro. */
export type ProSetupState = 'loading' | 'pending' | 'complete'

/**
 * The signed-in pro's set-up state: `loading` until their profile arrives, so the header never
 * flashes links an unfinished pro can't use. A failed profile request counts as `complete`; the
 * route guard still decides where the pro may go. Shares the profile query, so it costs no extra
 * request.
 */
export function useProSetupState(): ProSetupState {
  const session = useSession()
  const proId =
    session.status === 'authenticated' && session.account.role === 'PROVIDER'
      ? session.account.id
      : null
  const profile = useQuery({ ...profileQuery(proId ?? ''), enabled: proId !== null })
  if (proId === null || profile.isError) return 'complete'
  if (profile.data === undefined) return 'loading'
  return profile.data.onboarding.complete ? 'complete' : 'pending'
}

export function offeringsQuery(accountId: string) {
  return queryOptions({
    queryKey: proKeys.offerings(accountId),
    queryFn: () => unwrap(api.GET('/api/v1/providers/me/offerings')),
  })
}

export function workingHoursQuery(accountId: string) {
  return queryOptions({
    queryKey: proKeys.hours(accountId),
    queryFn: () => unwrap(api.GET('/api/v1/providers/me/working-hours')),
  })
}

export function useMyOfferings() {
  const account = useSignedInAccount()
  return useQuery(offeringsQuery(account.id))
}

export function useMyWorkingHours() {
  const account = useSignedInAccount()
  return useQuery(workingHoursQuery(account.id))
}

export function saveWorkingHours(body: WorkingHoursRequest) {
  return api.PUT('/api/v1/providers/me/working-hours', { body })
}

export function saveProfile(body: ProviderProfileRequest) {
  return api.PUT('/api/v1/providers/me/profile', { body })
}

export function createOffering(body: CreateOfferingRequest) {
  return api.POST('/api/v1/providers/me/offerings', { body })
}

export function updateOffering(offeringId: string, body: UpdateOfferingRequest) {
  return api.PATCH('/api/v1/providers/me/offerings/{offeringId}', {
    params: { path: { offeringId } },
    body,
  })
}
