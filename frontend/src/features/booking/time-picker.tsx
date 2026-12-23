import { type Ref, useId } from 'react'
import { CHOSEN_TILE, DayCalendar, DayCalendarSkeleton, FREE_TILE } from '@/components/day-calendar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { ProviderSlots } from '@/features/discovery/api'
import { longDate, slotTime } from '@/features/discovery/format'
import { cn } from '@/lib/utils'
import { sameInstant } from './book-state'

interface TimePickerProps {
  slots: ProviderSlots | undefined
  pending: boolean
  failed: boolean
  /** The times shown are still the previous length's. */
  stale: boolean
  onRetry: () => void
  timeZone: string
  /** The day being looked at; the first free day when null or no longer free. */
  date: string | null
  start: string | null
  onDate: (date: string) => void
  onStart: (start: string, date: string) => void
  error?: string
  /** The start times, for moving focus there when none is chosen. */
  startsRef?: Ref<HTMLFieldSetElement>
}

/** The calendar and, on a wide screen, the chosen day's times beside it. */
const LAYOUT =
  'grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 md:grid-cols-[22rem_minmax(0,1fr)] md:gap-10'
/** As many columns of times as fit, three on a phone. */
const TIMES = 'grid grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))] gap-2'

/**
 * Free days on a calendar, then that day's free start times as radio buttons. Only times
 * the API offers can be picked, so every choice here is one the API will accept unless someone
 * else books it first.
 */
export function TimePicker({
  slots,
  pending,
  failed,
  stale,
  onRetry,
  timeZone,
  date,
  start,
  onDate,
  onStart,
  error,
  startsRef,
}: TimePickerProps) {
  const ids = useId()
  const day = slots?.days.find((item) => item.date === date) ?? slots?.days[0]

  if (pending) {
    return (
      <div role="status" className={LAYOUT}>
        <span className="sr-only">Loading free times</span>
        <DayCalendarSkeleton timeZone={timeZone} className="max-w-sm md:max-w-none" />
        <div className={cn(TIMES, 'md:pt-7')}>
          {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((key) => (
            <Skeleton key={key} className="h-11 rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  if (failed || !slots) {
    return (
      <div role="alert" className="max-w-md rounded-xl bg-destructive-soft/60 p-4 text-sm">
        <p className="font-semibold">Free times couldn’t be loaded.</p>
        <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      </div>
    )
  }

  if (!day) {
    return (
      <p data-stale={stale} aria-busy={stale} className="text-sm">
        <span className="font-semibold">No free times in the next 30 days.</span>{' '}
        <span className="text-muted-foreground">Try a shorter job or another service.</span>
      </p>
    )
  }

  return (
    <div data-stale={stale} aria-busy={stale} className={LAYOUT}>
      <DayCalendar
        days={slots.days}
        selected={day.date}
        onSelect={onDate}
        timeZone={timeZone}
        className="max-w-sm md:max-w-none"
      />

      <fieldset
        ref={startsRef}
        className="min-w-0"
        aria-describedby={error ? `${ids}-error` : undefined}
      >
        {/* The height of the calendar's title, so the two line up side by side. */}
        <legend className="font-semibold leading-7">
          <span className="sr-only">Start time on</span> {longDate(day.date)}
        </legend>
        <div className={cn(TIMES, 'mt-1')}>
          {day.starts.map((item) => {
            const checked = sameInstant(item, start)
            return (
              <label
                key={item}
                className={cn(
                  'relative flex h-11 cursor-pointer items-center justify-center rounded-lg border font-medium text-sm tabular-nums transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                  checked ? CHOSEN_TILE : FREE_TILE
                )}
              >
                <input
                  type="radio"
                  name={`${ids}-start`}
                  value={item}
                  checked={checked}
                  onChange={() => onStart(item, day.date)}
                  className="sr-only"
                />
                {slotTime(item, timeZone)}
              </label>
            )
          })}
        </div>
        {error ? (
          <p id={`${ids}-error`} role="alert" className="mt-2 font-medium text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </fieldset>
    </div>
  )
}
