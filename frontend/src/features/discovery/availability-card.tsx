import { ArrowRight, CalendarClock, CalendarOff } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'
import { useViewerRole } from '@/app/navigation'
import { DayCalendar, DayCalendarSkeleton, FREE_TILE } from '@/components/day-calendar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { SelectField } from '@/features/auth/form-fields'
import { bookPath } from '@/features/booking/book-state'
import { formatDuration } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import { type PublicOffering, type PublicProvider, useProviderSlots } from './api'
import { firstName, longDate, slotTime } from './format'

/** Times shown for a day before "Show all": three rows, which keeps the card short. */
const TIMES_SHOWN = 9
const TIME_TILE = 'flex h-11 items-center justify-center rounded-lg border font-medium'

/** The length a job blocks: the fixed duration, or the shortest booking for hourly work. */
export function jobMinutes(offering: PublicOffering): number {
  return offering.durationMinutes ?? offering.minimumDurationMinutes ?? 60
}

/** The offering with the shortest job, which has the most free starts; ties keep list order. */
export function shortestOffering(offerings: PublicOffering[]): PublicOffering | undefined {
  return offerings.reduce<PublicOffering | undefined>(
    (best, item) => (best === undefined || jobMinutes(item) < jobMinutes(best) ? item : best),
    undefined
  )
}

/**
 * The pro's next free start times for one of their services. Slots depend on the job's length, so
 * the visitor picks the service first; the shortest is chosen to begin with.
 */
export function AvailabilityCard({ pro }: { pro: PublicProvider }) {
  const ids = useId()
  const [offeringId, setOfferingId] = useState(() => shortestOffering(pro.offerings)?.id ?? '')
  const offering = pro.offerings.find((item) => item.id === offeringId) ?? pro.offerings[0]
  const minutes = offering && pro.bookable ? jobMinutes(offering) : null
  const slots = useProviderSlots(pro.id, minutes)
  const [chosenDay, setChosenDay] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const name = firstName(pro.displayName)
  // Guests may start booking: the flow sends them to log in and back.
  const viewer = useViewerRole()
  const canBook = viewer === 'guest' || viewer === 'customer'

  const days = slots.data?.days ?? []
  // No starts at all can mean two things: the diary is full, or the job is longer than any
  // unbroken stretch of the pro's working hours, which no amount of waiting fixes.
  const tooLong =
    minutes !== null && slots.data !== undefined && minutes > slots.data.longestStretchMinutes
  const day = days.find((item) => item.date === chosenDay) ?? days[0]
  const times = day ? (showAll ? day.starts : day.starts.slice(0, TIMES_SHOWN)) : []

  function choose(date: string) {
    setChosenDay(date)
    setShowAll(false)
  }

  // One short line for screen readers when the times change, instead of re-reading the whole list.
  const status = !minutes
    ? ''
    : slots.isPending
      ? 'Loading free times'
      : slots.isError
        ? ''
        : !day
          ? tooLong
            ? 'No working stretch is long enough for this service'
            : 'Fully booked for the next 30 days'
          : `${day.starts.length} free ${day.starts.length === 1 ? 'time' : 'times'}, ${longDate(day.date)}`

  return (
    <section
      aria-labelledby={`${ids}-heading`}
      // Pinned, it scrolls inside only once "Show all" makes it taller than the window. Book
      // stays at its foot then, and focus is scrolled clear of it.
      className="pinned:max-h-[calc(100dvh-7rem)] pinned:scroll-pb-20 pinned:overflow-y-auto rounded-2xl border bg-card shadow-md"
    >
      <div className="p-4 pb-3 sm:p-5 sm:pb-3">
        <h2 id={`${ids}-heading`} className="flex items-center gap-2 font-semibold text-xl">
          <CalendarClock aria-hidden="true" className="size-5 text-primary" />
          Next available
        </h2>

        {!pro.bookable ? (
          <div className="mt-4 flex gap-3 rounded-xl bg-muted p-4 text-sm">
            <CalendarOff
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-muted-foreground"
            />
            <p>
              <span className="font-semibold">Not taking bookings right now.</span>
            </p>
          </div>
        ) : (
          <>
            {pro.offerings.length > 1 ? (
              <SelectField
                id={`${ids}-service`}
                label="Service"
                className="mt-3"
                value={offering?.id}
                onChange={(event) => {
                  // The chosen day stays, if this service has it free.
                  setOfferingId(event.target.value)
                  setShowAll(false)
                }}
              >
                {pro.offerings.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </SelectField>
            ) : null}

            <p role="status" className="sr-only">
              {status}
            </p>
            <div className="mt-3">
              {slots.isPending ? (
                <SlotsSkeleton timeZone={pro.timeZone} />
              ) : slots.isError ? (
                <div role="alert" className="rounded-xl bg-destructive-soft/60 p-4 text-sm">
                  <p className="font-semibold">Times couldn’t be loaded.</p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => void slots.refetch()}
                    disabled={slots.isFetching}
                  >
                    Try again
                  </Button>
                </div>
              ) : !day ? (
                <div className="flex gap-3 rounded-xl bg-muted p-4 text-sm">
                  <CalendarOff
                    aria-hidden="true"
                    className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                  />
                  {tooLong && slots.data && minutes ? (
                    <p>
                      <span className="font-semibold">Too long for one visit.</span>{' '}
                      <span className="text-muted-foreground">
                        {name} works at most {formatDuration(slots.data.longestStretchMinutes)} in
                        one go, and this job takes {formatDuration(minutes)}. Pick a shorter service
                        to see times.
                      </span>
                    </p>
                  ) : (
                    <p>
                      <span className="font-semibold">Fully booked for the next 30 days.</span>{' '}
                      <span className="text-muted-foreground">Try a shorter service.</span>
                    </p>
                  )}
                </div>
              ) : (
                <div data-stale={slots.isPlaceholderData}>
                  <DayCalendar
                    days={days}
                    selected={day.date}
                    onSelect={choose}
                    timeZone={pro.timeZone}
                  />

                  <h3 className="mt-3 font-semibold">{longDate(day.date)}</h3>
                  {/* Room for three rows and "Show all", so another day moves nothing below. */}
                  <div className="mt-2 min-h-48">
                    <ul aria-label="Free start times" className="grid grid-cols-3 gap-2">
                      {times.map((start) => (
                        <li key={start} className="text-sm tabular-nums">
                          {/* Held-over times belong to the last service: same look, no link. */}
                          {canBook && !slots.isPlaceholderData ? (
                            <Link
                              // Everything the first step asks: the flow opens at the next.
                              to={bookPath(pro.id, {
                                service: offering?.id ?? null,
                                date: day.date,
                                start,
                              })}
                              aria-label={`Book ${slotTime(start, pro.timeZone)}, ${longDate(day.date)}`}
                              className={cn(
                                TIME_TILE,
                                FREE_TILE,
                                'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
                              )}
                            >
                              {slotTime(start, pro.timeZone)}
                            </Link>
                          ) : (
                            <span className={cn(TIME_TILE, canBook ? FREE_TILE : 'bg-muted/50')}>
                              {slotTime(start, pro.timeZone)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {day.starts.length > TIMES_SHOWN ? (
                      <Button
                        variant="link"
                        className="h-11 px-0"
                        onClick={() => setShowAll((value) => !value)}
                        aria-expanded={showAll}
                      >
                        {showAll ? 'Show fewer times' : `Show all ${day.starts.length} times`}
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {pro.bookable && offering ? (
        <div className="pinned:sticky bottom-0 -mt-2 rounded-b-2xl bg-card px-4 pt-2 pb-4 sm:px-5 sm:pb-5">
          {canBook ? (
            <Button asChild size="lg" className="w-full">
              <Link to={bookPath(pro.id, { service: offering.id, date: chosenDay })}>
                Book {name}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <p className="rounded-xl bg-muted p-4 text-muted-foreground text-sm">
              Booking is for customer accounts.
            </p>
          )}
        </div>
      ) : null}
    </section>
  )
}

function SlotsSkeleton({ timeZone }: { timeZone: string }) {
  return (
    <div aria-hidden="true">
      <DayCalendarSkeleton timeZone={timeZone} />
      <Skeleton className="mt-3 h-6 w-48" />
      <div className="mt-2 grid min-h-48 grid-cols-3 content-start gap-2">
        {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((key) => (
          <Skeleton key={key} className="h-11 rounded-lg" />
        ))}
      </div>
    </div>
  )
}
