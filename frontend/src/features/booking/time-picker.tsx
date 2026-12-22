import { CalendarOff, RefreshCw, TriangleAlert } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { ProviderSlots } from '@/features/discovery/api'
import { dayLabel, slotTime } from '@/features/discovery/format'
import { cn } from '@/lib/utils'
import { sameInstant } from './book-state'

interface TimePickerProps {
  slots: ProviderSlots | undefined
  pending: boolean
  failed: boolean
  refreshing: boolean
  onRetry: () => void
  timeZone: string
  /** The day being looked at; the first free day when null or no longer free. */
  date: string | null
  start: string | null
  onDate: (date: string) => void
  onStart: (start: string, date: string) => void
  /** Why the time has to be chosen again, e.g. someone else just booked it. */
  notice: string | null
  error?: string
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
  refreshing,
  onRetry,
  timeZone,
  date,
  start,
  onDate,
  onStart,
  notice,
  error,
}: TimePickerProps) {
  const ids = useId()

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

  const day = slots.days.find((item) => item.date === date) ?? slots.days[0]

  return (
    <div aria-busy={refreshing} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      {notice ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-signal/40 bg-signal-soft px-4 py-3 text-signal-foreground text-sm"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>
            <span className="font-semibold">{notice}</span>{' '}
            {refreshing ? (
              <span className="inline-flex items-center gap-1">
                <RefreshCw aria-hidden="true" className="size-3.5 animate-spin" />
                Updating the free times…
              </span>
            ) : (
              'The times below are up to date.'
            )}
          </p>
        </div>
      ) : null}

      {!day ? (
        <div className="flex gap-3 rounded-xl bg-muted p-4 text-sm">
          <CalendarOff
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-muted-foreground"
          />
          <p>
            <span className="font-semibold">No free times in the next 30 days.</span>{' '}
            <span className="text-muted-foreground">
              Try a shorter job, another service, or check back later as times free up.
            </span>
          </p>
        </div>
      ) : (
        <>
          <fieldset className="min-w-0">
            <legend className="mb-2 font-medium text-sm">Day</legend>
            <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pt-1 pb-2 [scrollbar-width:thin]">
              {slots.days.map((item) => {
                const label = dayLabel(item.date, timeZone)
                const checked = item.date === day.date
                const [weekday, ...rest] = label.short.split(' ')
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
                    <span className="font-semibold">{weekday?.replace(/,$/, '')}</span>
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        checked ? 'text-primary-foreground/80' : 'text-muted-foreground'
                      )}
                    >
                      {rest.join(' ') ||
                        `${item.starts.length} ${item.starts.length === 1 ? 'time' : 'times'}`}
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset className="min-w-0" aria-describedby={error ? `${ids}-error` : undefined}>
            <legend className="mb-2 font-medium text-sm">
              Start time on {dayLabel(day.date, timeZone).long}
            </legend>
            <div
              className={cn(
                'grid grid-cols-3 gap-2 sm:grid-cols-4',
                refreshing && 'opacity-60 transition-opacity'
              )}
            >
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
