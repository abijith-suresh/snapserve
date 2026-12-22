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
import { type ReactNode, useEffect, useRef, useState } from 'react'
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
import { BookingReviewSection } from '@/features/review/booking-review'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { type Booking, type BookingViewer, useBooking } from './api'
import { BookingActions } from './booking-actions'
import { bookingDay, describeStatus, momentLabel, timelineLabel, timeRange } from './format'
import { StatusBadge } from './status-badge'
import { useBookingControls } from './use-booking-controls'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const LIST = { CUSTOMER: '/bookings', PROVIDER: '/pro/bookings' } as const

/** Which side of a booking the signed-in account is on; only customers and pros get here. */
function useViewer(): BookingViewer {
  return useSignedInAccount().role === 'PROVIDER' ? 'PROVIDER' : 'CUSTOMER'
}

/** One booking, as its customer or its pro sees it: status, history, terms and what to do next. */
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
  const viewer = useViewer()
  const isPro = viewer === 'PROVIDER'
  const other = isPro ? booking.customer : booking.pro
  const name = firstName(other.displayName)
  const status = describeStatus(booking.status, name, viewer)
  // Still "confirmed" after its time: only the pro marking it completed moves it on.
  const overdue = booking.status === 'CONFIRMED' && Date.parse(booking.scheduledEnd) <= Date.now()
  const { controls, notice, dialog } = useBookingControls()
  const heading = useRef<HTMLHeadingElement>(null)
  const Icon = categoryIcon(booking.service.category.slug)
  const zone = booking.timeZone

  return (
    <Shell>
      <title>{`${booking.service.title} with ${other.displayName} | SnapServe`}</title>
      {notice}
      {dialog}
      {justBooked && booking.status === 'REQUESTED' ? (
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
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-3 rounded-sm font-bold text-headline outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {booking.service.title}
      </h1>
      <p className="mt-2 max-w-xl text-lead text-muted-foreground">
        {overdue
          ? isPro
            ? 'The booked time has passed. Mark it completed once the job is done.'
            : `The booked time has passed. It shows as completed once ${name} marks it.`
          : status.explanation}
      </p>
      {booking.actions.length > 0 ? (
        <div className="mt-6">
          <BookingActions
            booking={booking}
            viewer={viewer}
            controls={controls}
            focusAfter={heading}
          />
        </div>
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

      <section
        aria-label="Booking details"
        className="relative mt-8 overflow-hidden rounded-2xl border bg-card shadow-md"
      >
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <UserAvatar
            name={other.displayName}
            photoUrl={isPro ? undefined : booking.pro.photoUrl}
          />
          <div className="min-w-0 flex-1">
            <p className="text-muted-foreground text-sm">{isPro ? 'Customer' : 'Your pro'}</p>
            {isPro ? (
              <p className="font-semibold text-lg">{other.displayName}</p>
            ) : (
              <Link
                to={`/pros/${booking.pro.id}`}
                className="rounded-sm font-semibold text-lg outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {other.displayName}
              </Link>
            )}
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
            <Detail
              icon={MessageSquareText}
              term={isPro ? `${name}’s note` : `Your note to ${name}`}
              wide
            >
              <span className="whitespace-pre-line font-normal">{booking.note}</span>
            </Detail>
          ) : null}
        </dl>
      </section>

      <Timeline booking={booking} viewer={viewer} />

      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild variant={booking.actions.length > 0 ? 'outline' : 'default'}>
          <Link to={LIST[viewer]}>
            <ArrowLeft aria-hidden="true" />
            All my bookings
          </Link>
        </Button>
        {isPro ? null : (
          <Button asChild variant="outline">
            <Link to="/pros">Find another pro</Link>
          </Button>
        )}
      </div>
    </Shell>
  )
}

/** Every step the booking has taken, with what the other person was told. Both sides see it. */
function Timeline({ booking, viewer }: { booking: Booking; viewer: BookingViewer }) {
  return (
    <section aria-labelledby="timeline-heading" className="mt-10">
      <h2 id="timeline-heading" className="font-semibold text-title">
        What’s happened
      </h2>
      <ol className="mt-4">
        {booking.timeline.map((entry, index) => {
          const said =
            entry.status === 'DECLINED'
              ? booking.declineNote
              : entry.status === 'CANCELLED'
                ? booking.cancellation?.reason
                : undefined
          return (
            <li key={entry.status} className="flex gap-4">
              <div aria-hidden="true" className="flex flex-col items-center">
                <span className="mt-1.5 size-3 shrink-0 rounded-full bg-primary" />
                {index < booking.timeline.length - 1 ? (
                  <span className="w-0.5 flex-1 bg-border" />
                ) : null}
              </div>
              <div className="min-w-0 pb-5">
                <p className="font-semibold">{timelineLabel(entry.status, booking, viewer)}</p>
                <p className="text-muted-foreground text-sm tabular-nums">
                  <time dateTime={entry.at}>{momentLabel(entry.at, booking.timeZone)}</time>
                </p>
                {said ? (
                  <blockquote className="mt-2 whitespace-pre-line break-words rounded-lg bg-muted px-3 py-2 text-sm">
                    {said}
                  </blockquote>
                ) : null}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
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
