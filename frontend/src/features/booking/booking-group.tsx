import { ChevronRight, type LucideIcon, MapPin, MessageSquareText, Star } from 'lucide-react'
import { type ReactNode, type RefObject, useRef } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { UserAvatar } from '@/components/user-avatar'
import { formatInr } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import { type Booking, type BookingGroup, useBookingGroup } from './api'
import { BookingActions, type BookingControls } from './booking-actions'
import { bookingDay, timeRange } from './format'
import { StatusBadge } from './status-badge'

interface GroupProps {
  group: BookingGroup
  title: string
  icon: LucideIcon
  emptyTitle: string
  emptyBody: ReactNode
  /**
   * Leave the whole section out while there is nothing in it. `fallback` then takes the focus when
   * the last booking leaves, since the section's own heading leaves with it.
   */
  hideWhenEmpty?: { fallback: RefObject<HTMLHeadingElement | null> }
  /** One booking; `heading` is where focus goes once an action moves the booking on. */
  children: (booking: Booking, heading: RefObject<HTMLHeadingElement | null>) => ReactNode
}

/** A titled, paged list of one group of bookings, with its count. */
export function BookingGroupSection({
  group,
  title,
  icon,
  emptyTitle,
  emptyBody,
  hideWhenEmpty,
  children,
}: GroupProps) {
  const query = useBookingGroup(group)
  const heading = useRef<HTMLHeadingElement>(null)
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const total = query.data?.pages.at(-1)?.totalItems
  const headingId = `group-${group.toLowerCase()}`
  const afterChange = hideWhenEmpty && total === 1 ? hideWhenEmpty.fallback : heading

  if (hideWhenEmpty && !query.isError && !total) return null

  return (
    <section aria-labelledby={headingId}>
      <h2
        ref={heading}
        id={headingId}
        tabIndex={-1}
        className="rounded-sm font-semibold text-title outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {title}
        {total ? <span className="ml-2 text-muted-foreground tabular-nums">{total}</span> : null}
      </h2>
      {query.isPending ? (
        <div role="status" className="mt-4">
          <span className="sr-only">Loading {title.toLowerCase()}</span>
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : query.isError && !query.data ? (
        <ErrorState
          titleAs="h3"
          className="mt-4 py-8 sm:py-8"
          title={`${title} couldn’t be loaded`}
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
              Try again
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          titleAs="h3"
          icon={icon}
          className="mt-4 py-8 sm:py-8"
          title={emptyTitle}
          description={emptyBody}
        />
      ) : (
        <>
          <ul className="mt-4 grid gap-3">
            {items.map((booking) => (
              <li key={booking.id}>{children(booking, afterChange)}</li>
            ))}
          </ul>
          {query.hasNextPage ? (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => void query.fetchNextPage()}
              disabled={query.isFetchingNextPage}
            >
              {query.isFetchingNextPage ? 'Loading…' : `Show more ${title.toLowerCase()}`}
            </Button>
          ) : null}
        </>
      )}
    </section>
  )
}

/** A customer's booking in a list: the whole card opens it. */
export function CustomerBookingRow({ booking }: { booking: Booking }) {
  const zone = booking.timeZone
  return (
    <Link
      to={`/bookings/${booking.id}`}
      className="group flex items-center gap-4 rounded-2xl border bg-card p-4 outline-none transition-colors hover:border-foreground/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:p-5"
    >
      <UserAvatar name={booking.pro.displayName} photoUrl={booking.pro.photoUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="break-words font-semibold leading-snug">{booking.service.title}</h3>
          <StatusBadge status={booking.status} />
        </div>
        <p className="mt-1 text-muted-foreground text-sm">
          with {booking.pro.displayName} · {bookingDay(booking.scheduledStart, zone)},{' '}
          <span className="tabular-nums">
            {timeRange(booking.scheduledStart, booking.scheduledEnd, zone)}
          </span>
        </p>
        <p className="mt-1 text-sm sm:hidden">
          <span className="font-semibold tabular-nums">{formatInr(booking.price.amount)}</span>{' '}
          <span className="text-muted-foreground">{priceKind(booking)}</span>
        </p>
        {booking.canReview ? (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-signal-soft px-3 py-1 font-semibold text-signal-foreground text-sm">
            <Star aria-hidden="true" className="size-4" fill="currentColor" strokeWidth={0} />
            Leave a review
          </p>
        ) : null}
      </div>
      <div className="hidden shrink-0 text-right sm:block">
        <p className="font-bold tabular-nums">{formatInr(booking.price.amount)}</p>
        <p className="text-muted-foreground text-xs">{priceKind(booking)}</p>
      </div>
      <ChevronRight
        aria-hidden="true"
        className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  )
}

function priceKind(booking: Booking): string {
  return booking.price.estimate ? 'estimate' : 'fixed price'
}

/**
 * A job as the pro needs it: when, what, who, where, the price, the customer's note and the
 * buttons to deal with it there and then.
 */
export function ProJobCard({
  booking,
  controls,
  focusAfter,
}: {
  booking: Booking
  controls: BookingControls
  focusAfter: RefObject<HTMLElement | null>
}) {
  const zone = booking.timeZone
  const titleId = `job-${booking.id}`
  const whenId = `job-when-${booking.id}`
  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        'rounded-2xl border bg-card p-4 shadow-xs sm:p-5',
        booking.status === 'REQUESTED' && 'border-signal/60'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p id={whenId} className="font-bold text-lg leading-snug">
          {bookingDay(booking.scheduledStart, zone)}
          <span className="block tabular-nums">
            {timeRange(booking.scheduledStart, booking.scheduledEnd, zone)}
          </span>
        </p>
        <p className="shrink-0 text-right">
          <span className="block font-bold text-lg tabular-nums">
            {formatInr(booking.price.amount)}
          </span>
          <span className="block text-muted-foreground text-xs">{priceKind(booking)}</span>
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 id={titleId} className="break-words font-semibold">
          {booking.service.title}
        </h3>
        <StatusBadge status={booking.status} />
      </div>
      <p className="text-muted-foreground text-sm">for {booking.customer.displayName}</p>
      <p className="mt-3 flex items-start gap-2 text-sm">
        <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 break-words">
          {[
            booking.address.line1,
            booking.address.line2,
            `${booking.address.city} ${booking.address.postalCode}`,
          ]
            .filter(Boolean)
            .join(', ')}
        </span>
      </p>
      {booking.note ? (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
          <MessageSquareText
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          />
          <span className="min-w-0 whitespace-pre-line break-words">
            <span className="sr-only">Customer’s note: </span>
            {booking.note}
          </span>
        </p>
      ) : null}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <BookingActions
          booking={booking}
          viewer="PROVIDER"
          controls={controls}
          focusAfter={focusAfter}
          describedBy={`${titleId} ${whenId}`}
        />
        <Button asChild variant="link" className="sm:ml-auto">
          <Link to={`/pro/bookings/${booking.id}`} aria-describedby={`${titleId} ${whenId}`}>
            Details
          </Link>
        </Button>
      </div>
    </article>
  )
}
