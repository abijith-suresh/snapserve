import { CalendarPlus, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { UserAvatar } from '@/components/user-avatar'
import { type Booking, useMyBookings } from '@/features/booking/api'
import { bookingDay, timeRange } from '@/features/booking/format'
import { StatusBadge } from '@/features/booking/status-badge'
import { formatInr } from '@/features/pro/format'
import { useSignedInAccount } from './use-signed-in-account'

/** The customer's home: their booking requests and where each one stands. */
export function CustomerBookingsPage() {
  const account = useSignedInAccount()
  const bookings = useMyBookings()
  const items = bookings.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 lg:py-16">
      <title>Your bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Your bookings</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        Hi {account.displayName}. Requests you send, and the pro’s answer, show up here.
      </p>

      {bookings.isPending ? (
        <div role="status" className="mt-10 grid gap-3">
          <span className="sr-only">Loading your bookings</span>
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : bookings.isError ? (
        <ErrorState
          className="mt-10"
          title="Your bookings couldn’t be loaded"
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void bookings.refetch()} disabled={bookings.isFetching}>
              Try again
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          className="mt-10"
          icon={CalendarPlus}
          title="No bookings yet"
          description={
            <p>Find a pro for the job, pick a time that suits you, and send them a request.</p>
          }
          actions={
            <Button asChild>
              <Link to="/pros">Find a pro</Link>
            </Button>
          }
        />
      ) : (
        <>
          <ul className="mt-10 grid gap-3">
            {items.map((booking) => (
              <li key={booking.id}>
                <BookingRow booking={booking} />
              </li>
            ))}
          </ul>
          {bookings.hasNextPage ? (
            <Button
              variant="outline"
              className="mt-6"
              onClick={() => void bookings.fetchNextPage()}
              disabled={bookings.isFetchingNextPage}
            >
              {bookings.isFetchingNextPage ? 'Loading…' : 'Show more bookings'}
            </Button>
          ) : null}
        </>
      )}
    </div>
  )
}

function BookingRow({ booking }: { booking: Booking }) {
  const zone = booking.timeZone
  return (
    <Link
      to={`/bookings/${booking.id}`}
      className="group flex items-center gap-4 rounded-2xl border bg-card p-4 outline-none transition-colors hover:border-foreground/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:p-5"
    >
      <UserAvatar name={booking.pro.displayName} photoUrl={booking.pro.photoUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="break-words font-semibold leading-snug">{booking.service.title}</h2>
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
          <span className="text-muted-foreground">
            {booking.price.estimate ? 'estimate' : 'fixed price'}
          </span>
        </p>
      </div>
      <div className="hidden shrink-0 text-right sm:block">
        <p className="font-bold tabular-nums">{formatInr(booking.price.amount)}</p>
        <p className="text-muted-foreground text-xs">
          {booking.price.estimate ? 'estimate' : 'fixed price'}
        </p>
      </div>
      <ChevronRight
        aria-hidden="true"
        className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
      />
    </Link>
  )
}
