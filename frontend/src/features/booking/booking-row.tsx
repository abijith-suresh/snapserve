import { type ReactNode, type RefObject, useId } from 'react'
import { Link } from 'react-router'
import { slotTime } from '@/features/discovery/format'
import { formatInr } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import type { Booking, BookingViewer } from './api'
import { BookingActions, type BookingControls } from './booking-actions'
import { awaitingCompletion, rowTime, statusLabel } from './format'

/*
 * One row design for every list of bookings. The title is the only link and is stretched over the
 * row, so the whole row opens the booking while buttons and links beside it stay their own
 * controls instead of being nested inside one.
 */

const ROW =
  'relative -mx-3 grid items-center gap-x-4 rounded-lg px-3 py-3 transition-colors hover:bg-muted/60'

/** Lifted above the stretched title link. */
const ABOVE = 'relative z-10'

interface RowProps {
  booking: Booking
  viewer: BookingViewer
}

function path({ booking, viewer }: RowProps): string {
  return viewer === 'PROVIDER' ? `/pro/bookings/${booking.id}` : `/bookings/${booking.id}`
}

/** The other person, who a row names. */
function otherName({ booking, viewer }: RowProps): string {
  return viewer === 'PROVIDER' ? booking.customer.displayName : booking.pro.displayName
}

function Title({
  id,
  to,
  as: Heading,
  describedBy,
  children,
}: {
  id: string
  to: string
  as: 'h3' | 'h4'
  describedBy?: string
  children: ReactNode
}) {
  return (
    <Heading className="break-words font-semibold leading-snug">
      <Link
        id={id}
        to={to}
        aria-describedby={describedBy}
        className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
      >
        {children}
      </Link>
    </Heading>
  )
}

/**
 * A booking that is waiting on someone: a request, or a job whose time has passed. The pro gets the
 * buttons to deal with it there and then.
 */
export function WaitingRow({
  booking,
  viewer,
  actions,
}: RowProps & {
  actions?: { controls: BookingControls; focusAfter: RefObject<HTMLElement | null> }
}) {
  const titleId = useId()
  const whenId = useId()
  const passed = awaitingCompletion(booking)
  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        ROW,
        'grid-cols-[minmax(0,1fr)_auto]',
        actions
          ? 'md:grid-cols-[minmax(0,1fr)_13rem_5rem_13rem]'
          : 'md:grid-cols-[minmax(0,1fr)_13rem_5rem]'
      )}
    >
      <div className="col-start-1 row-start-1 min-w-0">
        <Title id={titleId} to={path({ booking, viewer })} as="h3" describedBy={whenId}>
          {booking.service.title}
        </Title>
        {viewer === 'CUSTOMER' ? (
          <p className="text-muted-foreground text-sm">with {booking.pro.displayName}</p>
        ) : null}
      </div>
      <p
        id={whenId}
        className="col-span-2 row-start-2 text-muted-foreground tabular-nums md:col-span-1 md:col-start-2 md:row-start-1"
      >
        {passed ? 'Was ' : null}
        {rowTime(booking.scheduledStart, booking.timeZone)}
      </p>
      {passed ? null : (
        <p className="col-start-2 row-start-1 text-right font-semibold tabular-nums md:col-start-3">
          {formatInr(booking.price.amount)}
        </p>
      )}
      {actions ? (
        <BookingActions
          inRow
          booking={booking}
          viewer={viewer}
          controls={actions.controls}
          focusAfter={actions.focusAfter}
          describedBy={`${titleId} ${whenId}`}
          className={cn(
            ABOVE,
            'col-span-2 row-start-3 mt-2 justify-self-start md:col-span-1 md:col-start-4 md:row-start-1 md:mt-0'
          )}
        />
      ) : null}
    </article>
  )
}

/** A job on a day that already heads the list, so the row only needs its time. */
export function ComingRow({ booking, viewer }: RowProps) {
  const titleId = useId()
  const timeId = useId()
  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        ROW,
        'grid-cols-[5rem_minmax(0,1fr)] items-baseline md:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)]'
      )}
    >
      <p id={timeId} className="row-span-2 self-start tabular-nums md:row-span-1 md:self-baseline">
        {slotTime(booking.scheduledStart, booking.timeZone)}
      </p>
      <Title id={titleId} to={path({ booking, viewer })} as="h4" describedBy={timeId}>
        {booking.service.title}
      </Title>
      <p className="col-start-2 break-words text-muted-foreground text-sm md:col-start-3">
        {viewer === 'PROVIDER'
          ? `${booking.customer.displayName}, ${booking.address.city}`
          : `with ${booking.pro.displayName}`}
      </p>
    </article>
  )
}

/** A booking that is over, where how it ended is what matters. */
export function PastRow({ booking, viewer }: RowProps) {
  const titleId = useId()
  const whenId = useId()
  const statusId = useId()
  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        ROW,
        'grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_13rem_5rem_11rem]'
      )}
    >
      <div className="col-start-1 row-start-1 min-w-0">
        <Title
          id={titleId}
          to={path({ booking, viewer })}
          as="h3"
          describedBy={`${whenId} ${statusId}`}
        >
          {booking.service.title}
        </Title>
        <p className="break-words text-muted-foreground text-sm">
          {viewer === 'PROVIDER' ? 'for' : 'with'} {otherName({ booking, viewer })}
        </p>
      </div>
      <p
        id={whenId}
        className="col-span-2 row-start-2 text-muted-foreground text-sm tabular-nums md:col-span-1 md:col-start-2 md:row-start-1 md:text-base"
      >
        {rowTime(booking.scheduledStart, booking.timeZone)}
      </p>
      <p className="col-start-2 row-start-1 text-right tabular-nums md:col-start-3">
        {formatInr(booking.price.amount)}
      </p>
      <div className="col-span-2 row-start-3 flex flex-wrap items-center justify-between gap-x-4 md:col-span-1 md:col-start-4 md:row-start-1 md:block">
        <p id={statusId} className="text-muted-foreground text-sm">
          {statusLabel(booking, viewer)}
        </p>
        {booking.canReview ? (
          <Link
            to={path({ booking, viewer })}
            aria-describedby={titleId}
            className={cn(
              ABOVE,
              'inline-flex min-h-11 items-center rounded-sm font-semibold text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50'
            )}
          >
            Leave a review
          </Link>
        ) : null}
      </div>
    </article>
  )
}
