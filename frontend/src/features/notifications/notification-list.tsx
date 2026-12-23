import { useQueryClient } from '@tanstack/react-query'
import { BellRing, CircleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { bookingKeys } from '@/features/booking/api'
import { proKeys } from '@/features/pro/api'
import { cn } from '@/lib/utils'
import type { Account } from '@/shared/api/session'
import { type Notification, useMarkRead, useNotifications } from './api'
import { relativeTime } from './format'

interface NotificationListProps {
  account: Account
  /** Called when a notification is opened, to close the panel. */
  onOpen: () => void
}

/** The panel's body: recent notifications, newest first, with older ones on request. */
export function NotificationList({ account, onOpen }: NotificationListProps) {
  const query = useNotifications(account.id)
  const markRead = useMarkRead(account.id)
  const queryClient = useQueryClient()

  if (query.isPending) return <Loading />

  if (!query.data) {
    return (
      <div role="alert" className="flex flex-col items-center px-6 py-10 text-center">
        <CircleAlert aria-hidden="true" className="size-7 text-destructive" />
        <p className="mt-3 font-semibold">Couldn’t load your notifications</p>
        <p className="mt-1 text-muted-foreground text-sm">Check your connection and try again.</p>
        <Button className="mt-4" variant="outline" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    )
  }

  // A notification that arrives between two pages shifts the second, so drop any repeat.
  const items = [
    ...new Map(query.data.pages.flatMap((p) => p.items).map((item) => [item.id, item])).values(),
  ]

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 py-10 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
          <BellRing aria-hidden="true" className="size-6" strokeWidth={1.75} />
        </span>
        <p className="mt-3 font-semibold">Nothing yet</p>
        <p className="mt-1 text-muted-foreground text-sm">
          When a booking changes, you’ll hear about it here.
        </p>
      </div>
    )
  }

  const open = (item: Notification) => {
    if (!item.read) markRead.mutate(item.id)
    // Whatever changed, what is shown next must be current.
    void queryClient.invalidateQueries({ queryKey: bookingKeys.all(account.id) })
    void queryClient.invalidateQueries({ queryKey: proKeys.profile(account.id) })
    onOpen()
  }

  return (
    <>
      <ul className="divide-y">
        {items.map((item) => (
          <li key={item.id}>
            <NotificationRow item={item} role={account.role} onOpen={() => open(item)} />
          </li>
        ))}
      </ul>
      {query.hasNextPage ? (
        <div className="border-t p-2">
          <Button
            variant="ghost"
            className="w-full"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? 'Loading…' : 'Show older'}
          </Button>
        </div>
      ) : null}
    </>
  )
}

function NotificationRow({
  item,
  role,
  onOpen,
}: {
  item: Notification
  role: Account['role']
  onOpen: () => void
}) {
  const area = role === 'PROVIDER' ? '/pro/bookings' : '/bookings'
  const className = cn(
    'flex w-full gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset',
    !item.read && 'bg-accent/50'
  )
  const content = (
    <>
      <span
        aria-hidden="true"
        className={cn('mt-2 size-2 shrink-0 rounded-full', !item.read && 'bg-primary')}
      />
      <span className="min-w-0 flex-1">
        {item.read ? null : <span className="sr-only">Unread. </span>}
        <span className={cn('block text-sm', item.read ? 'font-medium' : 'font-bold')}>
          {item.title}
        </span>
        {item.body ? (
          <span className="mt-0.5 line-clamp-3 break-words text-muted-foreground text-sm">
            {item.body}
          </span>
        ) : null}
        <time
          dateTime={item.createdAt}
          title={new Date(item.createdAt).toLocaleString()}
          className="mt-1 block text-muted-foreground text-xs"
        >
          {relativeTime(item.createdAt)}
        </time>
      </span>
    </>
  )
  // Approval news is about the pro themselves, so it leads to their dashboard.
  const approvalNews = item.type === 'PRO_APPROVED' || item.type === 'PRO_SENT_BACK'
  const to = item.bookingId ? `${area}/${item.bookingId}` : approvalNews ? '/pro/dashboard' : null
  return to ? (
    <Link to={to} className={className} onClick={onOpen}>
      {content}
    </Link>
  ) : (
    <button type="button" className={className} onClick={onOpen}>
      {content}
    </button>
  )
}

function Loading() {
  return (
    <div role="status" className="space-y-4 px-4 py-4">
      <span className="sr-only">Loading notifications</span>
      {['a', 'b', 'c'].map((key) => (
        <div key={key} className="space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      ))}
    </div>
  )
}
