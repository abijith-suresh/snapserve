import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useCallback, useState, useSyncExternalStore } from 'react'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { bookingKeys } from './api'
import { type Ask, type BookingControls, ReasonDialog } from './booking-actions'
import { type Freshness, Notice } from './notice'

interface Refusal {
  message: string
  bookingId: string
  /** How often each query on screen had been answered when the action was refused. */
  seen: ReadonlyMap<string, number>
}

function onScreen(queryClient: QueryClient, accountId: string) {
  return queryClient
    .getQueryCache()
    .findAll({ queryKey: bookingKeys.all(accountId), type: 'active' })
}

/**
 * What a page of bookings holds on behalf of its cards, so that a refresh can move or remove a
 * card without losing anything: the open confirmation with what was typed into it, and the notice
 * that an action was refused. The notice calls the page up to date only once every booking query
 * on it has been answered again, however that came about: the refresh after the refusal, a retry
 * or the next poll.
 */
export function useBookingControls() {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const [ask, setAsk] = useState<Ask | null>(null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)

  const subscribe = useCallback(
    (changed: () => void) => queryClient.getQueryCache().subscribe(changed),
    [queryClient]
  )
  const freshness = useSyncExternalStore(subscribe, (): Freshness => {
    if (!refusal) return 'fresh'
    const behind = onScreen(queryClient, account.id).filter(
      (query) => query.state.dataUpdateCount <= (refusal.seen.get(query.queryHash) ?? 0)
    )
    if (behind.length === 0) return 'fresh'
    return behind.some((query) => query.state.fetchStatus === 'fetching') ? 'refreshing' : 'failed'
  })

  const onStale = (message: string, bookingId: string) =>
    setRefusal({
      message,
      bookingId,
      seen: new Map(
        onScreen(queryClient, account.id).map((query) => [
          query.queryHash,
          query.state.dataUpdateCount,
        ])
      ),
    })

  const controls: BookingControls = {
    onAsk: setAsk,
    onStale,
    blockedId: refusal && freshness !== 'fresh' ? refusal.bookingId : null,
  }

  return {
    controls,
    notice: refusal ? (
      <Notice
        message={refusal.message}
        freshness={freshness}
        onRetry={() =>
          void queryClient.refetchQueries({
            queryKey: bookingKeys.all(account.id),
            type: 'active',
          })
        }
        onDismiss={() => setRefusal(null)}
      />
    ) : null,
    dialog: ask ? <ReasonDialog ask={ask} onClose={() => setAsk(null)} onStale={onStale} /> : null,
  }
}
