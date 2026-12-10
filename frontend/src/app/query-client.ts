import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/features/pro/api'

const MAX_RETRIES = 3

/**
 * Whether a failed query is worth retrying. A 4xx is the API's answer (not found, not allowed,
 * invalid filter) and asking again changes nothing, so it shows at once; network failures and 5xx
 * are retried a few times.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
  return failureCount < MAX_RETRIES
}

/** The app's query cache, with its production defaults. */
export function createQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: shouldRetry } } })
}
