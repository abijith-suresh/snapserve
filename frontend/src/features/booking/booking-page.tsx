import {
  ArrowLeft,
  CalendarClock,
  CircleCheck,
  Clock,
  FileQuestion,
  IndianRupee,
  MapPin,
  MessageSquareText,
} from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Perforation } from '@/components/ui/perforation'
import { Skeleton } from '@/components/ui/skeleton'
import { UserAvatar } from '@/components/user-avatar'
import { categoryIcon } from '@/features/catalog/categories'
import { firstName, zoneName } from '@/features/discovery/format'
import { ApiError } from '@/features/pro/api'
import { formatDuration, formatInr } from '@/features/pro/format'
import { type Booking, useBooking } from './api'
import { bookingDay, describeStatus, timeRange } from './format'
import { StatusBadge } from './status-badge'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** One of the customer's bookings: its status and everything that was agreed. */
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
        <Skeleton className="mt-8 h-96 w-full rounded-2xl" />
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
  const name = firstName(booking.pro.displayName)
  const status = describeStatus(booking.status, name)
  const Icon = categoryIcon(booking.service.category.slug)
  const zone = booking.timeZone

  return (
    <Shell>
      <title>{`${booking.service.title} with ${booking.pro.displayName} | SnapServe`}</title>
      {justBooked ? (
        <div
          role="status"
          className="mb-8 flex items-start gap-3 rounded-2xl border border-success/30 bg-success-soft p-4 text-success sm:p-5"
        >
          <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-semibold">Request sent to {name}</p>
            <p className="mt-0.5 text-foreground/80 text-sm">
              The time is held for you while {name} decides. You’ll see their answer here.
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={booking.status} className="px-3 py-1 text-sm" />
        <span className="text-muted-foreground text-sm">Booking {booking.id.slice(0, 8)}</span>
      </div>
      <h1 className="mt-3 font-bold text-headline">{booking.service.title}</h1>
      <p className="mt-2 max-w-xl text-lead text-muted-foreground">{status.explanation}</p>

      <section
        aria-label="Booking details"
        className="relative mt-8 overflow-hidden rounded-2xl border bg-card shadow-md"
      >
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <UserAvatar name={booking.pro.displayName} photoUrl={booking.pro.photoUrl} />
          <div className="min-w-0 flex-1">
            <p className="text-muted-foreground text-sm">Your pro</p>
            <Link
              to={`/pros/${booking.pro.id}`}
              className="rounded-sm font-semibold text-lg outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {booking.pro.displayName}
            </Link>
          </div>
          <span className="hidden size-11 place-items-center rounded-xl bg-accent text-accent-foreground sm:grid">
            <Icon aria-hidden="true" className="size-5" />
          </span>
        </div>

        <Perforation />

        <dl className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
          <Detail icon={CalendarClock} term="When">
            <span className="block">{bookingDay(booking.scheduledStart, zone)}</span>
            <span className="block tabular-nums">
              {timeRange(booking.scheduledStart, booking.scheduledEnd, zone)}
            </span>
            <span className="block font-normal text-muted-foreground text-sm">
              {zoneName(zone)}
            </span>
          </Detail>
          <Detail icon={Clock} term="How long">
            {formatDuration(booking.durationMinutes)}
            <span className="block font-normal text-muted-foreground text-sm">
              {booking.service.category.name}
            </span>
          </Detail>
          <Detail icon={IndianRupee} term={booking.price.estimate ? 'Estimated price' : 'Price'}>
            <span className="tabular-nums">{formatInr(booking.price.amount)}</span>
            <span className="block font-normal text-muted-foreground text-sm">
              {booking.price.estimate
                ? `${formatInr(booking.service.unitPrice)} an hour × ${formatDuration(booking.durationMinutes)}`
                : 'Fixed price'}
            </span>
          </Detail>
          <Detail icon={MapPin} term="Where">
            <span className="block">{booking.address.line1}</span>
            {booking.address.line2 ? <span className="block">{booking.address.line2}</span> : null}
            <span className="block">
              {booking.address.city} {booking.address.postalCode}
            </span>
          </Detail>
          {booking.note ? (
            <Detail icon={MessageSquareText} term={`Your note to ${name}`} wide>
              <span className="whitespace-pre-line font-normal">{booking.note}</span>
            </Detail>
          ) : null}
        </dl>
      </section>

      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/bookings">
            <ArrowLeft aria-hidden="true" />
            All my bookings
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/pros">Find another pro</Link>
        </Button>
      </div>
    </Shell>
  )
}

function Detail({
  icon: Icon,
  term,
  children,
  wide = false,
}: {
  icon: typeof MapPin
  term: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <div className={wide ? 'flex items-start gap-3 sm:col-span-2' : 'flex items-start gap-3'}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <dt className="text-muted-foreground text-sm">{term}</dt>
        <dd className="break-words font-semibold">{children}</dd>
      </div>
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-3xl px-5 pt-8 pb-16 sm:px-8 lg:pt-12">{children}</div>
}

function NotFound() {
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
            <Link to="/bookings">My bookings</Link>
          </Button>
        }
      />
    </Shell>
  )
}
