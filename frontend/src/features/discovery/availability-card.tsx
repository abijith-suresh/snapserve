import { ArrowRight, CalendarClock, CalendarOff, Clock } from 'lucide-react'
import { type KeyboardEvent, useId, useState } from 'react'
import { Link } from 'react-router'
import { useViewerRole } from '@/app/navigation'
import { Button } from '@/components/ui/button'
import { Perforation } from '@/components/ui/perforation'
import { Skeleton } from '@/components/ui/skeleton'
import { bookPath } from '@/features/booking/book-state'
import { formatDuration } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import { type PublicOffering, type PublicProvider, useProviderSlots } from './api'
import { dayLabel, firstName, slotTime, zoneName } from './format'

/** How many days of slots to offer as tabs; more would crowd a phone. */
const DAYS_SHOWN = 7
/** Times shown for a day before "Show all". */
const TIMES_SHOWN = 12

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
  const [allDays, setAllDays] = useState(false)
  const name = firstName(pro.displayName)
  // Guests may start booking: the flow sends them to log in and back.
  const viewer = useViewerRole()
  const canBook = viewer === 'guest' || viewer === 'customer'

  const freeDays = slots.data?.days ?? []
  const days = allDays ? freeDays : freeDays.slice(0, DAYS_SHOWN)
  const hiddenDays = freeDays.length - days.length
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

  /** Arrow keys, Home and End move between day tabs and select the one they land on. */
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = days.length - 1
    const target =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null
    const next = target === null ? undefined : days[target]
    if (!next) return
    event.preventDefault()
    choose(next.date)
    document.getElementById(`${ids}-tab-${next.date}`)?.focus()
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
          : `${day.starts.length} free ${day.starts.length === 1 ? 'time' : 'times'}, ${dayLabel(day.date, pro.timeZone).long}`

  return (
    <section aria-labelledby={`${ids}-heading`} className="rounded-2xl border bg-card shadow-md">
      <div className="p-5 sm:p-6">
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
              <span className="font-semibold">Not taking bookings right now.</span>{' '}
              <span className="text-muted-foreground">
                {name} hasn’t set working hours yet, so there are no times to show.
              </span>
            </p>
          </div>
        ) : (
          <>
            {pro.offerings.length > 1 ? (
              <div className="mt-4 grid gap-2">
                <label htmlFor={`${ids}-service`} className="font-medium text-sm">
                  For
                </label>
                <select
                  id={`${ids}-service`}
                  value={offering?.id}
                  onChange={(event) => {
                    setOfferingId(event.target.value)
                    setChosenDay(null)
                    setShowAll(false)
                    setAllDays(false)
                  }}
                  className="h-11 w-full rounded-lg border border-input bg-card px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm"
                >
                  {pro.offerings.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} ({formatDuration(jobMinutes(item))})
                    </option>
                  ))}
                </select>
              </div>
            ) : offering ? (
              <p className="mt-2 text-muted-foreground text-sm">
                For {offering.title}, about {formatDuration(jobMinutes(offering))}
              </p>
            ) : null}

            <p role="status" className="sr-only">
              {status}
            </p>
            <div className="mt-5">
              {slots.isPending ? (
                <SlotsSkeleton />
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
              ) : days.length === 0 || !day ? (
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
                      <span className="text-muted-foreground">
                        Try a shorter service, or check back later as times free up.
                      </span>
                    </p>
                  )}
                </div>
              ) : (
                <div className={cn(slots.isPlaceholderData && 'opacity-60')}>
                  <div
                    role="tablist"
                    aria-label="Days"
                    className="-mr-5 flex snap-x scroll-px-0 gap-2 overflow-x-auto pr-10 pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] pointer-fine:[scrollbar-width:thin] sm:-mr-6"
                  >
                    {days.map((item, index) => {
                      const label = dayLabel(item.date, pro.timeZone)
                      const selected = item.date === day.date
                      return (
                        <button
                          key={item.date}
                          type="button"
                          role="tab"
                          id={`${ids}-tab-${item.date}`}
                          aria-selected={selected}
                          tabIndex={selected ? 0 : -1}
                          aria-controls={`${ids}-times`}
                          aria-label={`${label.long}, ${item.starts.length} ${item.starts.length === 1 ? 'time' : 'times'}`}
                          onClick={() => choose(item.date)}
                          onKeyDown={(event) => onTabKey(event, index)}
                          className={cn(
                            'flex min-w-[4.75rem] shrink-0 snap-start flex-col items-center rounded-xl border px-3 py-2 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
                            selected
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'bg-card hover:border-foreground/40'
                          )}
                        >
                          <span className="font-semibold">{label.short}</span>
                          <span
                            className={cn(
                              'text-xs tabular-nums',
                              selected ? 'text-primary-foreground/80' : 'text-muted-foreground'
                            )}
                          >
                            {item.starts.length} {item.starts.length === 1 ? 'time' : 'times'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  {hiddenDays > 0 || allDays ? (
                    <Button
                      variant="link"
                      className="mt-1 h-auto px-0 text-sm"
                      aria-expanded={allDays}
                      onClick={() => {
                        setAllDays((value) => !value)
                        if (allDays) setChosenDay(null)
                      }}
                    >
                      {allDays
                        ? 'Show fewer days'
                        : `${hiddenDays} more ${hiddenDays === 1 ? 'day' : 'days'} with free times`}
                    </Button>
                  ) : null}

                  <div
                    id={`${ids}-times`}
                    role="tabpanel"
                    aria-labelledby={`${ids}-tab-${day.date}`}
                    className="mt-4"
                  >
                    <ul
                      aria-label="Free start times"
                      className="grid grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-3"
                    >
                      {times.map((start) => (
                        <li key={start} className="text-sm tabular-nums">
                          {canBook ? (
                            <Link
                              to={bookPath(pro.id, {
                                service: offering?.id ?? null,
                                date: day.date,
                                start,
                              })}
                              aria-label={`Book ${slotTime(start, pro.timeZone)}, ${dayLabel(day.date, pro.timeZone).long}`}
                              className="-mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-1 outline-none transition-colors hover:bg-success-soft hover:text-success focus-visible:ring-[3px] focus-visible:ring-ring/50"
                            >
                              <span
                                aria-hidden="true"
                                className="size-1.5 shrink-0 rounded-full bg-success"
                              />
                              {slotTime(start, pro.timeZone)}
                            </Link>
                          ) : (
                            <span className="flex items-center gap-2 py-1">
                              <span
                                aria-hidden="true"
                                className="size-1.5 shrink-0 rounded-full bg-success"
                              />
                              {slotTime(start, pro.timeZone)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {day.starts.length > TIMES_SHOWN ? (
                      <Button
                        variant="link"
                        className="mt-2 h-auto px-0"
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
        <div className="px-5 pb-5 sm:px-6 sm:pb-6">
          {canBook ? (
            <Button asChild size="lg" className="w-full">
              <Link to={bookPath(pro.id, { service: offering.id })}>
                Book {name}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <p className="rounded-xl bg-muted p-4 text-muted-foreground text-sm">
              Booking is for customer accounts. You’re signed in as a{' '}
              {viewer === 'provider' ? 'pro' : 'admin'}.
            </p>
          )}
        </div>
      ) : null}

      {pro.bookable ? (
        <>
          <Perforation />
          <p className="flex gap-2.5 p-5 text-muted-foreground text-sm leading-relaxed sm:p-6">
            <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              Times are in {zoneName(pro.timeZone)} and free right now. A booking is a request until{' '}
              {name} accepts it.
            </span>
          </p>
        </>
      ) : null}
    </section>
  )
}

function SlotsSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="flex gap-2">
        {['a', 'b', 'c', 'd'].map((key) => (
          <Skeleton key={key} className="h-14 w-[4.75rem] rounded-xl" />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3">
        {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
          <Skeleton key={key} className="h-4 w-16" />
        ))}
      </div>
    </div>
  )
}
