import { type Ref, useEffect, useId, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { ProviderSlots } from '@/features/discovery/api'
import { dayLabel, dayMonth, slotTime } from '@/features/discovery/format'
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

/**
 * Free days as a scrolling strip, then that day's free start times as radio buttons. Only times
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

  // Bring the chosen day into the strip's view. Only the strip moves, never the page.
  const strip = useRef<HTMLDivElement>(null)
  const shownDate = pending || failed ? undefined : day?.date
  useEffect(() => {
    const row = strip.current
    const chosen = shownDate && row?.querySelector('input:checked')?.parentElement
    if (!row || !chosen) return
    const view = row.getBoundingClientRect()
    const box = chosen.getBoundingClientRect()
    // 4px: the strip's padding, which leaves room for a focus ring.
    if (box.left < view.left + 4 || box.right > view.right - 4) {
      row.scrollLeft += box.left - view.left - 4
    }
  }, [shownDate])

  if (pending) {
    return (
      <div role="status">
        <span className="sr-only">Loading free times</span>
        <div className="flex gap-2">
          {['a', 'b', 'c', 'd', 'e'].map((key) => (
            <Skeleton key={key} className="h-16 w-[4.75rem] rounded-xl" />
          ))}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
          {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((key) => (
            <Skeleton key={key} className="h-11 rounded-lg" />
          ))}
        </div>
      </div>
    )
  }

  if (failed || !slots) {
    return (
      <div role="alert" className="rounded-xl bg-destructive-soft/60 p-4 text-sm">
        <p className="font-semibold">Free times couldn’t be loaded.</p>
        <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      </div>
    )
  }

  return (
    <div
      data-stale={stale}
      aria-busy={stale}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4"
    >
      {!day ? (
        <p className="text-sm">
          <span className="font-semibold">No free times in the next 30 days.</span>{' '}
          <span className="text-muted-foreground">Try a shorter job or another service.</span>
        </p>
      ) : (
        <>
          <fieldset className="min-w-0">
            <legend className="mb-2 font-medium text-sm">Day</legend>
            {/* The scroll padding keeps snapping from pulling the first day past the text above. */}
            <div
              ref={strip}
              className="-mx-1 flex snap-x scroll-px-1 gap-2 overflow-x-auto px-1 pt-1 pb-2 [scrollbar-width:thin] motion-safe:scroll-smooth"
            >
              {slots.days.map((item) => {
                const label = dayLabel(item.date, timeZone)
                const checked = item.date === day.date
                // "Today", "Tomorrow" or the weekday, over the date.
                const name = label.short.split(' ')[0]?.replace(/,$/, '')
                return (
                  <label
                    key={item.date}
                    className={cn(
                      'relative flex min-w-[4.75rem] shrink-0 cursor-pointer snap-start flex-col items-center rounded-xl border px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                      checked
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-card hover:border-foreground/40'
                    )}
                  >
                    <input
                      type="radio"
                      name={`${ids}-day`}
                      value={item.date}
                      checked={checked}
                      onChange={() => onDate(item.date)}
                      className="sr-only"
                      aria-label={`${label.long}, ${item.starts.length} free ${item.starts.length === 1 ? 'time' : 'times'}`}
                    />
                    <span className="font-semibold">{name}</span>
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        checked ? 'text-primary-foreground/80' : 'text-muted-foreground'
                      )}
                    >
                      {dayMonth(item.date)}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset
            ref={startsRef}
            className="min-w-0"
            aria-describedby={error ? `${ids}-error` : undefined}
          >
            <legend className="mb-2 font-medium text-sm">
              Start time<span className="sr-only"> on {dayLabel(day.date, timeZone).long}</span>
            </legend>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {day.starts.map((item) => {
                const checked = sameInstant(item, start)
                return (
                  <label
                    key={item}
                    className={cn(
                      'flex h-11 cursor-pointer items-center justify-center rounded-lg border font-medium text-sm tabular-nums transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                      checked
                        ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                        : 'border-success/30 bg-success-soft text-success hover:border-success'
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
              <p
                id={`${ids}-error`}
                role="alert"
                className="mt-2 font-medium text-destructive text-sm"
              >
                {error}
              </p>
            ) : null}
          </fieldset>
        </>
      )}
    </div>
  )
}
