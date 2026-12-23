import { useQueryClient } from '@tanstack/react-query'
import { Bell, CheckCheck } from 'lucide-react'
import { type ComponentProps, useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { bookingKeys } from '@/features/booking/api'
import { proKeys } from '@/features/pro/api'
import { reviewKeys } from '@/features/review/api'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { type Account, useSession } from '@/shared/api/session'
import { notificationKeys, useMarkRead, useUnreadCount } from './api'
import { NotificationList } from './notification-list'

/** Focusable only from code, and shows it to keyboard users. */
const HEADING = 'rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'

/**
 * The header's bell, for customers and pros. Always mounted by the header, so it can also drop
 * the cached news of whoever was signed in before.
 */
export function NotificationBell() {
  const session = useSession()
  const queryClient = useQueryClient()
  const account = session.status === 'authenticated' ? session.account : null
  const accountId = account?.id

  useEffect(() => {
    queryClient.removeQueries({
      queryKey: notificationKeys.everyone,
      predicate: (query) => query.queryKey[1] !== accountId,
    })
  }, [accountId, queryClient])

  if (!account || account.role === 'ADMIN') return null
  return <SignedInBell key={account.id} account={account} />
}

/**
 * Puts focus on the panel itself when it opens, not on its first button: that is "Mark all read",
 * which a stray Enter would press.
 */
function focusPanel(event: Event) {
  event.preventDefault()
  ;(event.target as HTMLElement).focus()
}

/**
 * Follows the unread count. When it grows, something happened, so booking lists, counts and pages,
 * and a pro's reviews and profile (where an admin's decision shows), are fetched again, and the
 * returned message announces it once.
 */
function useNews(accountId: string) {
  const queryClient = useQueryClient()
  const unread = useUnreadCount(accountId).data?.unread
  const before = useRef<number>(undefined)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    if (unread === undefined) return
    const previous = before.current
    before.current = unread
    // Cleared on the way down, so climbing back to the same number is new text and is said again.
    if (previous !== undefined && unread < previous) setAnnouncement('')
    if (previous === undefined || unread <= previous) return
    setAnnouncement(unread === 1 ? '1 unread notification' : `${unread} unread notifications`)
    void queryClient.invalidateQueries({ queryKey: bookingKeys.all(accountId) })
    void queryClient.invalidateQueries({ queryKey: reviewKeys.mine(accountId) })
    void queryClient.invalidateQueries({ queryKey: proKeys.profile(accountId) })
    void queryClient.invalidateQueries({ queryKey: notificationKeys.list(accountId) })
  }, [unread, accountId, queryClient])

  return { unread: unread ?? 0, announcement }
}

function SignedInBell({ account }: { account: Account }) {
  const { unread, announcement } = useNews(account.id)
  const [open, setOpen] = useState(false)
  const wide = useMediaQuery('(min-width: 768px)')
  const titleId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  const queryClient = useQueryClient()
  const close = () => setOpen(false)
  // The list is fetched as it opens; ask for the count too, so the two agree.
  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) void queryClient.invalidateQueries({ queryKey: notificationKeys.unread(account.id) })
  }
  // "Mark all read" goes away once pressed, so focus moves to the heading, which stays.
  const keepFocus = () => heading.current?.focus()
  const trigger = <BellButton unread={unread} />
  const body = (
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      <NotificationList account={account} onOpen={close} />
    </div>
  )

  return (
    <>
      {/* A live region without the status role, which pages use for their own messages. */}
      <span aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </span>
      {wide ? (
        <Popover open={open} onOpenChange={onOpenChange}>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent
            align="end"
            aria-labelledby={titleId}
            onOpenAutoFocus={focusPanel}
            className="flex max-h-[min(32rem,var(--radix-popover-content-available-height))] w-96 flex-col overflow-hidden"
          >
            <div className="flex min-h-14 items-center justify-between gap-3 border-b py-2 pr-2 pl-4">
              <h2 ref={heading} id={titleId} tabIndex={-1} className={cn('font-semibold', HEADING)}>
                Notifications
              </h2>
              <MarkAllRead accountId={account.id} unread={unread} onPress={keepFocus} />
            </div>
            {body}
          </PopoverContent>
        </Popover>
      ) : (
        <Sheet open={open} onOpenChange={onOpenChange}>
          <SheetTrigger asChild>{trigger}</SheetTrigger>
          <SheetContent
            side="bottom"
            className="max-h-[85dvh] gap-0 rounded-t-2xl"
            onOpenAutoFocus={focusPanel}
          >
            {/* Room on the right for the sheet's close button. */}
            <div className="flex min-h-16 items-center justify-between gap-3 border-b py-2 pr-16 pl-4">
              <SheetTitle ref={heading} tabIndex={-1} className={cn('text-lg', HEADING)}>
                Notifications
              </SheetTitle>
              <MarkAllRead accountId={account.id} unread={unread} onPress={keepFocus} />
            </div>
            <SheetDescription className="sr-only">Changes to your bookings</SheetDescription>
            {body}
          </SheetContent>
        </Sheet>
      )}
    </>
  )
}

function BellButton({ unread, ...props }: ComponentProps<typeof Button> & { unread: number }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
      {...props}
    >
      <span className="relative">
        <Bell className="size-5" />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-2 -right-2.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-primary px-1 font-bold text-[0.6875rem] text-primary-foreground leading-none ring-2 ring-background"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </span>
    </Button>
  )
}

function MarkAllRead({
  accountId,
  unread,
  onPress,
}: {
  accountId: string
  unread: number
  onPress: () => void
}) {
  const markRead = useMarkRead(accountId)
  if (unread === 0) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        onPress()
        markRead.mutate(undefined)
      }}
    >
      <CheckCheck aria-hidden="true" />
      Mark all read
    </Button>
  )
}
