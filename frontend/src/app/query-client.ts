import { QueryClient } from '@tanstack/react-query'
import type { Middleware } from 'openapi-fetch'
import { ApiError } from '@/features/pro/api'
import { api } from '@/shared/api/client'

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

/** How long fetched data is shown without asking again, so going back doesn't refetch. */
export const STALE_TIME_MS = 30_000

/**
 * After any successful write, everything cached is out of date: each query asks again the next
 * time a page shows it, however recently it was fetched. Returns the undo.
 */
export function markStaleOnWrite(queryClient: QueryClient): () => void {
  const middleware: Middleware = {
    onResponse({ request, response }) {
      if (request.method !== 'GET' && response.ok) {
        void queryClient.invalidateQueries({ refetchType: 'none' })
      }
    },
  }
  api.use(middleware)
  return () => api.eject(middleware)
}

/** The app's query cache, with its production defaults. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: shouldRetry, staleTime: STALE_TIME_MS } },
  })
}
