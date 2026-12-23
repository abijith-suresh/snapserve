import { ChevronRight } from 'lucide-react'
import { type RefObject, useId } from 'react'
import { Link } from 'react-router'
import { Status } from '@/components/ui/status'
import { slotTime } from '@/features/discovery/format'
import { formatInr } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import type { Booking, BookingViewer } from './api'
import { BookingActions, type BookingControls } from './booking-actions'
import { rowStatus } from './booking-copy'
import { dateBlock, longDay } from './format'

/*
 * The one row for every list of bookings. The title is the only link and is stretched over the top
 * part, so that whole area opens the booking. The pro's buttons sit under it, outside the link.
 */

interface RowProps {
  booking: Booking
  viewer: BookingViewer
  /** The heading level the list's place on the page calls for. */
  as?: 'h2' | 'h3'
  /** Given to a pro, whose rows can deal with a booking there and then. */
  actions?: { controls: BookingControls; focusAfter: RefObject<HTMLElement | null> }
}

export function BookingRow({ booking, viewer, as: Heading = 'h3', actions }: RowProps) {
  const titleId = useId()
  const whenId = useId()
  const statusId = useId()
  const priceId = useId()
  const isPro = viewer === 'PROVIDER'
  const zone = booking.timeZone
  const date = dateBlock(booking.scheduledStart, zone)
  const status = rowStatus(booking, viewer)
  const person = isPro ? booking.customer.displayName : booking.pro.displayName
  const path = isPro ? `/pro/bookings/${booking.id}` : `/bookings/${booking.id}`
  // Cancelling is left to the booking's page.
  const inRow = actions && booking.actions.some((action) => action !== 'CANCEL')

  return (
    <article
      aria-labelledby={titleId}
      className="@container overflow-hidden rounded-2xl border bg-card shadow-xs transition-colors has-[a:hover]:border-primary/50"
    >
      <div className="relative grid @2xl:grid-cols-[3.5rem_minmax(0,1fr)_11rem_6rem_auto] grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center @2xl:gap-x-5 gap-x-3 gap-y-1 @2xl:p-4 p-3 transition-colors has-[a:active]:bg-muted has-[a:hover]:bg-muted/50">
        <div
          aria-hidden="true"
          className={cn(
            '@2xl:row-span-1 row-span-2 flex min-h-16 flex-col items-center justify-center self-start @2xl:self-center rounded-xl py-1.5 leading-tight',
            date.today ? 'bg-accent text-accent-foreground' : 'bg-muted'
          )}
        >
          <span className="font-semibold text-xs">{date.weekday}</span>
          <span className="font-bold text-2xl tabular-nums leading-none">{date.day}</span>
          {date.month ? <span className="mt-0.5 text-xs">{date.month}</span> : null}
        </div>
        <div className="min-w-0">
          <Heading className="break-words font-semibold leading-snug">
            <Link
              id={titleId}
              to={path}
              aria-describedby={`${whenId} ${statusId} ${priceId}`}
              className={cn(
                'outline-none after:absolute after:inset-0 after:rounded-t-2xl after:ring-inset focus-visible:after:ring-[3px] focus-visible:after:ring-ring',
                // Follows the card's corners when there are no buttons under it.
                !inRow && 'after:rounded-b-2xl'
              )}
            >
              {booking.service.title}
            </Link>
          </Heading>
          <p id={whenId} className="break-words text-muted-foreground text-sm">
            <span className="sr-only">{longDay(booking.scheduledStart, zone)},</span> {person},{' '}
            <span className="tabular-nums">{slotTime(booking.scheduledStart, zone)}</span>
          </p>
        </div>
        <div className="col-start-2 row-start-2 flex @2xl:contents flex-wrap items-baseline justify-between gap-x-3">
          <p id={statusId} className="@2xl:col-start-3 @2xl:row-start-1">
            <Status tone={status.tone}>{status.label}</Status>
          </p>
          <p
            id={priceId}
            className="@2xl:col-start-4 @2xl:row-start-1 @2xl:text-right font-semibold tabular-nums"
          >
            {formatInr(booking.price.amount)}
          </p>
        </div>
        <ChevronRight
          aria-hidden="true"
          className="@2xl:col-start-5 col-start-3 @2xl:row-span-1 row-span-2 row-start-1 size-5 shrink-0 text-muted-foreground"
        />
      </div>
      {actions && inRow ? (
        <div className="border-t px-3 py-2.5 @2xl:pr-4 @2xl:pl-[5.75rem]">
          <BookingActions
            inRow
            booking={booking}
            viewer={viewer}
            controls={actions.controls}
            focusAfter={actions.focusAfter}
            describedBy={`${titleId} ${whenId}`}
          />
        </div>
      ) : null}
    </article>
  )
}
