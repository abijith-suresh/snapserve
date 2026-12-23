import { ArrowLeft, FileQuestion, Phone } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { Page } from '@/components/layout/page'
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
import { type CardTone, progressOf, summaryOf } from './booking-copy'
import { BookingProgress } from './booking-progress'
import { longDay, timeRange } from './format'
import { useBookingControls } from './use-booking-controls'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const LIST = { CUSTOMER: '/bookings', PROVIDER: '/pro/bookings' } as const

/** The wash behind the headline: marigold while someone has to move, green while it's on. */
const TINT: Record<CardTone, string> = {
  waiting: 'bg-signal-soft',
  on: 'bg-success-soft',
  done: 'bg-card',
  off: 'bg-muted',
}

const CARD = 'rounded-2xl border bg-card shadow-xs'

/** Which side of a booking the signed-in account is on; only customers and pros get here. */
function useViewer(): BookingViewer {
  return useSignedInAccount().role === 'PROVIDER' ? 'PROVIDER' : 'CUSTOMER'
}

/**
 * One booking, as its customer or its pro sees it: where it stands, what happens next and the
 * action for it first, with its progress, and the appointment's facts beside them.
 */
export function BookingPage() {
  const { bookingId = '' } = useParams()
  return UUID.test(bookingId) ? <BookingFor key={bookingId} id={bookingId} /> : <NotFound />
}

function BookingFor({ id }: { id: string }) {
  const booking = useBooking(id)
  // As of the last answer. A poll that brings nothing new still moves this, so a page left open
  // notices that the job has started or ended.
  if (booking.data) return <Loaded booking={booking.data} now={booking.dataUpdatedAt} />
  if (booking.isError) {
    if (booking.error instanceof ApiError && booking.error.status === 404) return <NotFound />
    return (
      <Shell>
        <ErrorState
          titleAs="h1"
          title="This booking couldn’t be loaded"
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
        <Skeleton className="h-10 w-2/3 max-w-md" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    </Shell>
  )
}

function Loaded({ booking, now }: { booking: Booking; now: number }) {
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
  // Says where things stand, so it takes the focus when an action has changed that.
  const headline = useRef<HTMLHeadingElement>(null)
  // The status an action was taken on. Focus waits for the heading to say what came of it.
  const [actedOn, setActedOn] = useState<Booking['status']>()
  useEffect(() => {
    if (actedOn && booking.status !== actedOn) {
      headline.current?.focus()
      setActedOn(undefined)
    }
  }, [actedOn, booking.status])
  const headlineId = useId()
  const noteId = useId()
  const zone = booking.timeZone
  const summary = summaryOf(booking, viewer, now)
  // What the other person was told when it was turned down or called off.
  const said =
    booking.status === 'DECLINED'
      ? booking.declineNote
      : booking.status === 'CANCELLED'
        ? booking.cancellation?.reason
        : undefined
  // Sent only while the job is on or just over; marking it done comes first when that is possible.
  const call = other.phone ? (
    <Button
      asChild
      size="lg"
      variant={booking.actions.includes('COMPLETE') ? 'outline' : 'default'}
      className="h-auto min-h-12 basis-full flex-wrap whitespace-normal py-2 sm:basis-auto"
    >
      <a href={`tel:${other.phone.replace(/[^+\d]/g, '')}`}>
        <Phone aria-hidden="true" />
        Call {name}
        <span className="tabular-nums">{other.phone}</span>
      </a>
    </Button>
  ) : null

  return (
    <Shell>
      <title>{`${booking.service.title} with ${other.displayName} | SnapServe`}</title>
      {notice}
      {dialog}
      {justBooked && booking.status === 'REQUESTED' ? (
        <p role="status" className="mb-4 font-semibold text-success">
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
      <h1 className="mt-1 break-words font-bold text-headline">{booking.service.title}</h1>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:items-start">
        <section aria-labelledby={headlineId} className={cn(CARD, 'overflow-hidden')}>
          <div className={cn('p-5 sm:p-6', TINT[summary.tone])}>
            <h2
              ref={headline}
              id={headlineId}
              tabIndex={-1}
              className="break-words rounded-sm font-bold text-title outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {summary.headline}
            </h2>
            <p className="mt-1 max-w-prose">{summary.next}</p>
            {said ? (
              <blockquote className="mt-3 max-w-prose whitespace-pre-line break-words border-input border-l-2 pl-3">
                {said}
              </blockquote>
            ) : null}
            <BookingActions
              booking={booking}
              viewer={viewer}
              controls={controls}
              focusAfter={headline}
              onChanged={setActedOn}
              extra={call}
              className="mt-4 gap-x-4"
            />
            {summary.findPro ? (
              <Button asChild size="lg" className="mt-4">
                <Link to="/pros">Find another pro</Link>
              </Button>
            ) : null}
          </div>
          <div className="border-t p-5 sm:p-6">
            <BookingProgress
              steps={progressOf(booking, viewer, now)}
              timeZone={zone}
              review={
                booking.canReview || booking.review ? (
                  <BookingReviewSection
                    booking={booking}
                    viewer={viewer}
                    onStale={(message) => controls.onStale(message, booking.id)}
                  />
                ) : undefined
              }
            />
          </div>
        </section>

        <aside aria-label="Appointment" className={cn(CARD, 'p-5 sm:p-6 lg:row-span-2')}>
          <dl className="grid gap-4">
            <Fact term="When">
              <span className="block font-bold text-title">
                {longDay(booking.scheduledStart, zone)}
              </span>
              <span className="block tabular-nums">
                {timeRange(booking.scheduledStart, booking.scheduledEnd, zone)}
              </span>
            </Fact>
            <Fact term={isPro ? 'Customer' : 'Pro'}>
              {isPro ? (
                <span className="font-semibold">{other.displayName}</span>
              ) : (
                <Link
                  to={`/pros/${booking.pro.id}`}
                  className="-my-2.5 inline-block rounded-sm py-2.5 font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {other.displayName}
                </Link>
              )}
            </Fact>
            <Fact term="Where">
              <span className="block">{booking.address.line1}</span>
              {booking.address.line2 ? (
                <span className="block">{booking.address.line2}</span>
              ) : null}
              <span className="block">
                {booking.address.city} {booking.address.postalCode}
              </span>
            </Fact>
            <div className="flex items-baseline justify-between gap-4 border-t pt-4">
              <dt>{booking.price.estimate ? 'Estimated price' : 'Price'}</dt>
              <dd className="text-right">
                <span className="font-bold text-title tabular-nums">
                  {formatInr(booking.price.amount)}
                </span>
                {booking.price.estimate ? (
                  <span className="block text-muted-foreground text-sm">
                    {formatInr(booking.service.unitPrice)} an hour ×{' '}
                    {formatDuration(booking.durationMinutes)}
                  </span>
                ) : null}
              </dd>
            </div>
          </dl>
        </aside>

        {booking.note ? (
          <section aria-labelledby={noteId} className="min-w-0 lg:col-start-1">
            <h2 id={noteId} className="text-muted-foreground text-sm">
              {isPro ? `${name}’s note` : 'Your note'}
            </h2>
            <p className="mt-1 max-w-prose whitespace-pre-line break-words">{booking.note}</p>
          </section>
        ) : null}
      </div>
    </Shell>
  )
}

/** One of the appointment's facts. Its value says what it is, so the term is only spoken. */
function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0 break-words">
      <dt className="sr-only">{term}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return <Page>{children}</Page>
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
        actions={
          <Button asChild>
            <Link to={LIST[viewer]}>My bookings</Link>
          </Button>
        }
      />
    </Shell>
  )
}
