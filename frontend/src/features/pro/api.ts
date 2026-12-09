import { useQuery } from '@tanstack/react-query'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'

export type Category = components['schemas']['Category']
export type City = components['schemas']['City']
export type ProviderProfile = components['schemas']['ProviderProfile']
export type ProviderProfileRequest = components['schemas']['ProviderProfileRequest']
export type Offering = components['schemas']['Offering']
export type CreateOfferingRequest = components['schemas']['CreateOfferingRequest']
export type UpdateOfferingRequest = components['schemas']['UpdateOfferingRequest']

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

async function unwrap<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>
): Promise<T> {
  const { data, error, response } = await call
  if (data === undefined) throw new ApiError(response.status, error)
  return data
}

/** Reference data changes rarely; keep it for the session. */
const CATALOG_STALE_TIME = 60 * 60 * 1000

export function useCategories() {
  return useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
    staleTime: CATALOG_STALE_TIME,
  })
}

export function useCities() {
  return useQuery({
    queryKey: ['catalog', 'cities'],
    queryFn: () => unwrap(api.GET('/api/v1/cities')),
    staleTime: CATALOG_STALE_TIME,
  })
}

/** Keys include the account, so another account in the same tab never sees this one's data. */
export const proKeys = {
  profile: (accountId: string) => ['pro', accountId, 'profile'] as const,
  offerings: (accountId: string) => ['pro', accountId, 'offerings'] as const,
}

export function useMyProfile() {
  const account = useSignedInAccount()
  return useQuery({
    queryKey: proKeys.profile(account.id),
    queryFn: () => unwrap(api.GET('/api/v1/providers/me/profile')),
  })
}

export function useMyOfferings() {
  const account = useSignedInAccount()
  return useQuery({
    queryKey: proKeys.offerings(account.id),
    queryFn: () => unwrap(api.GET('/api/v1/providers/me/offerings')),
  })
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
