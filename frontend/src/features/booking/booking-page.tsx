import { ArrowLeft, FileQuestion } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { firstName } from '@/features/discovery/format'
import { ApiError } from '@/features/pro/api'
import { formatDuration, formatInr } from '@/features/pro/format'
import { BookingReviewSection } from '@/features/review/booking-review'
import { cn } from '@/lib/utils'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { type Booking, type BookingViewer, useBooking } from './api'
import { BookingActions } from './booking-actions'
import { bookingDay, describeStatus, statusLabel, timeRange } from './format'
import { TONE } from './status-text'
import { useBookingControls } from './use-booking-controls'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const LIST = { CUSTOMER: '/bookings', PROVIDER: '/pro/bookings' } as const

/** Which side of a booking the signed-in account is on; only customers and pros get here. */
function useViewer(): BookingViewer {
  return useSignedInAccount().role === 'PROVIDER' ? 'PROVIDER' : 'CUSTOMER'
}

/** One booking, as its customer or its pro sees it: what, when, who, where and what to do next. */
export function BookingPage() {
  const { bookingId = '' } = useParams()
  return UUID.test(bookingId) ? <BookingFor key={bookingId} id={bookingId} /> : <NotFound />
}

function BookingFor({ id }: { id: string }) {
  const booking = useBooking(id)
  if (booking.data) return <Loaded booking={booking.data} />
  if (booking.isError) {
    if (booking.error instanceof ApiError && booking.error.status === 404) return <NotFound />
    return (
      <Shell>
        <ErrorState
          titleAs="h1"
          title="This booking couldn’t be loaded"
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void booking.refetch()} disabled={booking.isFetching}>
              {booking.isFetching ? 'Trying again…' : 'Try again'}
            </Button>
          }
        />
      </Shell>
    )
  }
  return (
    <Shell>
      <div role="status">
        <span className="sr-only">Loading the booking</span>
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="mt-8 h-64 w-full" />
      </div>
    </Shell>
  )
}

function Loaded({ booking }: { booking: Booking }) {
  const location = useLocation()
  const navigate = useNavigate()
  // Show the banner for this visit only: clear the history state so a reload or Back doesn't
  // announce the request again.
  const [justBooked] = useState(
    () => (location.state as { justBooked?: boolean } | null)?.justBooked === true
  )
  useEffect(() => {
    if ((location.state as { justBooked?: boolean } | null)?.justBooked) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
    }
  }, [location, navigate])
  const viewer = useViewer()
  const isPro = viewer === 'PROVIDER'
  const other = isPro ? booking.customer : booking.pro
  const name = firstName(other.displayName)
  const { controls, notice, dialog } = useBookingControls()
  const heading = useRef<HTMLHeadingElement>(null)
  const zone = booking.timeZone
  // What the other person was told when it was turned down or called off.
  const said =
    booking.status === 'DECLINED'
      ? booking.declineNote
      : booking.status === 'CANCELLED'
        ? booking.cancellation?.reason
        : undefined
  const fellThrough = ['DECLINED', 'CANCELLED', 'EXPIRED'].includes(booking.status)

  return (
    <Shell>
      <title>{`${booking.service.title} with ${other.displayName} | SnapServe`}</title>
      {notice}
      {dialog}
      {justBooked && booking.status === 'REQUESTED' ? (
        <p role="status" className="mb-6 font-semibold text-success">
          Request sent to {name}
        </p>
      ) : null}

      <Link
        to={LIST[viewer]}
        className="inline-flex min-h-11 items-center gap-2 rounded-sm font-semibold text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Bookings
      </Link>
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-2 break-words rounded-sm font-bold text-headline outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {booking.service.title}
      </h1>
      <p className={cn('mt-2 font-semibold', TONE[describeStatus(booking.status).tone])}>
        {statusLabel(booking, viewer)}
      </p>
      {said ? (
        <blockquote className="mt-2 max-w-xl whitespace-pre-line break-words">{said}</blockquote>
      ) : null}

      <dl className="mt-8 grid gap-4 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-x-6">
        <Detail term="When">
          <span className="block">{bookingDay(booking.scheduledStart, zone)}</span>
          <span className="block tabular-nums">
            {timeRange(booking.scheduledStart, booking.scheduledEnd, zone)}
          </span>
        </Detail>
        <Detail term={isPro ? 'Customer' : 'Pro'}>
          {isPro ? (
            other.displayName
          ) : (
            <Link
              to={`/pros/${booking.pro.id}`}
              className="-my-2.5 inline-block rounded-sm py-2.5 text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {other.displayName}
            </Link>
          )}
        </Detail>
        <Detail term="Where">
          <span className="block">{booking.address.line1}</span>
          {booking.address.line2 ? <span className="block">{booking.address.line2}</span> : null}
          <span className="block">
            {booking.address.city} {booking.address.postalCode}
          </span>
        </Detail>
        {booking.note ? (
          <Detail term="Note">
            <span className="whitespace-pre-line">{booking.note}</span>
          </Detail>
        ) : null}
        <Detail term={booking.price.estimate ? 'Estimated price' : 'Price'}>
          <span className="tabular-nums">{formatInr(booking.price.amount)}</span>
          {booking.price.estimate ? (
            <span className="block text-muted-foreground text-sm">
              {formatInr(booking.service.unitPrice)} an hour ×{' '}
              {formatDuration(booking.durationMinutes)}
            </span>
          ) : null}
        </Detail>
      </dl>

      {booking.actions.length > 0 ? (
        <BookingActions
          booking={booking}
          viewer={viewer}
          controls={controls}
          focusAfter={heading}
          className="mt-8 gap-x-4"
        />
      ) : null}
      {fellThrough && !isPro ? (
        <Button asChild size="lg" className="mt-8">
          <Link to="/pros">Find another pro</Link>
        </Button>
      ) : null}

      {booking.status === 'COMPLETED' ? (
        <div className="mt-8">
          <BookingReviewSection
            booking={booking}
            viewer={viewer}
            onStale={(message) => controls.onStale(message, booking.id)}
          />
        </div>
      ) : null}
    </Shell>
  )
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 sm:col-span-2 sm:grid-cols-subgrid sm:items-baseline">
      <dt className="text-muted-foreground text-sm">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-3xl px-5 pt-8 pb-16 sm:px-8 lg:pt-12">{children}</div>
}

function NotFound() {
  const viewer = useViewer()
  return (
    <Shell>
      <title>Booking not found | SnapServe</title>
      <EmptyState
        titleAs="h1"
        icon={FileQuestion}
        title="There’s no such booking"
        description={<p>The link may be wrong, or the booking belongs to another account.</p>}
        actions={
          <Button asChild>
            <Link to={LIST[viewer]}>My bookings</Link>
          </Button>
        }
      />
    </Shell>
  )
}
