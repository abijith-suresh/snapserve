import { CalendarClock, CalendarOff, Clock } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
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

/**
 * The pro's next free start times for one of their services. Slots depend on the job's length, so
 * the visitor picks the service first; the shortest is chosen to begin with.
 */
export function AvailabilityCard({ pro }: { pro: PublicProvider }) {
  const ids = useId()
  const [offeringId, setOfferingId] = useState(pro.offerings[0]?.id ?? '')
  const offering = pro.offerings.find((item) => item.id === offeringId) ?? pro.offerings[0]
  const minutes = offering && pro.bookable ? jobMinutes(offering) : null
  const slots = useProviderSlots(pro.id, minutes)
  const [chosenDay, setChosenDay] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const name = firstName(pro.displayName)

  const days = slots.data?.days.slice(0, DAYS_SHOWN) ?? []
  const day = days.find((item) => item.date === chosenDay) ?? days[0]
  const times = day ? (showAll ? day.starts : day.starts.slice(0, TIMES_SHOWN)) : []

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

            <div aria-live="polite" aria-busy={slots.isFetching} className="mt-5">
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
                  <p>
                    <span className="font-semibold">Fully booked for the next 30 days.</span>{' '}
                    <span className="text-muted-foreground">
                      Try a shorter service, or check back later as times free up.
                    </span>
                  </p>
                </div>
              ) : (
                <div className={cn(slots.isPlaceholderData && 'opacity-60')}>
                  <div
                    role="tablist"
                    aria-label="Days"
                    className="flex snap-x gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]"
                  >
                    {days.map((item) => {
                      const label = dayLabel(item.date, pro.timeZone)
                      const selected = item.date === day.date
                      return (
                        <button
                          key={item.date}
                          type="button"
                          role="tab"
                          id={`${ids}-tab-${item.date}`}
                          aria-selected={selected}
                          aria-controls={`${ids}-times`}
                          aria-label={`${label.long}, ${item.starts.length} ${item.starts.length === 1 ? 'time' : 'times'}`}
                          onClick={() => {
                            setChosenDay(item.date)
                            setShowAll(false)
                          }}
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

                  <div
                    id={`${ids}-times`}
                    role="tabpanel"
                    aria-labelledby={`${ids}-tab-${day.date}`}
                    className="mt-4"
                  >
                    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-3">
                      {times.map((start) => (
                        <li
                          key={start}
                          className="flex h-10 items-center justify-center rounded-lg border border-success/30 bg-success-soft font-medium text-sm text-success tabular-nums"
                        >
                          {slotTime(start, pro.timeZone)}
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

      {pro.bookable ? (
        <>
          <div aria-hidden="true" className="relative h-0 border-t-2 border-dashed">
            <span className="absolute -top-3 -left-3 size-6 rounded-full border-r bg-background" />
            <span className="absolute -top-3 -right-3 size-6 rounded-full border-l bg-background" />
          </div>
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
    <div role="status">
      <span className="sr-only">Loading free times</span>
      <div className="flex gap-2">
        {['a', 'b', 'c', 'd'].map((key) => (
          <Skeleton key={key} className="h-14 w-[4.75rem] rounded-xl" />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
          <Skeleton key={key} className="h-10 rounded-lg" />
        ))}
      </div>
    </div>
  )
}
