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
 * The one row for every list of bookings. The title is the only link and is stretched over the row,
 * so all of it opens the booking. The pro's buttons sit above that, outside the link: in the status
 * column when the row is wide, in a strip of their own when it isn't.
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
      <div className="relative grid @2xl:grid-cols-[3.5rem_minmax(0,1fr)_13rem_6rem_auto] grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center @2xl:gap-x-5 gap-x-3 gap-y-1 @2xl:p-4 p-3 transition-colors has-[a:active]:bg-muted has-[a:hover]:bg-muted/50">
        <div
          aria-hidden="true"
          className={cn(
            '@2xl:row-span-1 row-span-2 flex h-[4.5rem] flex-col items-center justify-center self-start @2xl:self-center rounded-xl leading-tight',
            date.today ? 'bg-accent text-accent-foreground' : 'bg-muted'
          )}
        >
          <span className="font-semibold text-xs">{date.weekday}</span>
          <span className="font-bold text-2xl tabular-nums leading-none">{date.day}</span>
          <span className="mt-0.5 text-xs">{date.month}</span>
        </div>
        <div className="min-w-0">
          <Heading className="break-words font-semibold leading-snug">
            <Link
              id={titleId}
              to={path}
              aria-describedby={`${whenId} ${statusId} ${priceId}`}
              className="outline-none after:absolute after:inset-0 after:rounded-2xl after:ring-inset focus-visible:after:ring-[3px] focus-visible:after:ring-ring"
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
          {/* On a wide row the buttons stand where the status would only have repeated them. */}
          <p
            id={statusId}
            className={cn('@2xl:col-start-3 @2xl:row-start-1', inRow && '@2xl:sr-only')}
          >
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
        {actions && inRow ? (
          <div className="relative z-10 @2xl:col-span-1 col-span-full @2xl:col-start-3 @2xl:row-start-1 row-start-3 @2xl:m-0 -mx-3 mt-2 -mb-3 @2xl:justify-self-end border-t @2xl:border-t-0 @2xl:p-0 px-3 py-2.5">
            <BookingActions
              inRow
              className="@2xl:flex-nowrap @2xl:justify-end"
              booking={booking}
              viewer={viewer}
              controls={actions.controls}
              focusAfter={actions.focusAfter}
              describedBy={`${titleId} ${whenId}`}
            />
          </div>
        ) : null}
      </div>
    </article>
  )
}
