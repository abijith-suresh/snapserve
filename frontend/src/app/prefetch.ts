import { useQueryClient } from '@tanstack/react-query'
import { searchQuery } from '@/features/discovery/api'
import { readSearch } from '@/features/discovery/search-state'
import {
  categoriesQuery,
  citiesQuery,
  offeringsQuery,
  profileQuery,
  workingHoursQuery,
} from '@/features/pro/api'
import { useSession } from '@/shared/api/session'

/** Props for a link that fetches its page's data as soon as someone looks likely to follow it. */
export function onIntent(prefetch: () => void) {
  return { onPointerEnter: prefetch, onPointerDown: prefetch, onFocus: prefetch }
}

/**
 * Fetches what a page in the navigation shows first. Bookings are left out: they are always
 * refetched on arrival, so what is on screen is never old.
 */
export function usePrefetchPage() {
  const queryClient = useQueryClient()
  const session = useSession()
  const accountId = session.status === 'authenticated' ? session.account.id : null

  return (to: string) => {
    if (to === '/pros') {
      void queryClient.prefetchQuery(categoriesQuery)
      void queryClient.prefetchQuery(citiesQuery)
      void queryClient.prefetchQuery(searchQuery(readSearch(new URLSearchParams())))
    }
    if (!accountId) return
    if (to === '/settings/services') void queryClient.prefetchQuery(offeringsQuery(accountId))
    if (to === '/settings/hours') void queryClient.prefetchQuery(workingHoursQuery(accountId))
    if (to === '/settings/profile') void queryClient.prefetchQuery(profileQuery(accountId))
  }
}
