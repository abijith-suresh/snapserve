import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { addDays, localDate, longDate } from '@/features/discovery/format'
import { cn } from '@/lib/utils'

/** How something free to pick looks, a day or a start time, and how it looks once chosen. */
export const FREE_TILE = 'border-success/30 bg-success-soft text-success hover:border-success'
export const CHOSEN_TILE = 'border-primary bg-primary text-primary-foreground shadow-sm'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
/** How far past today, in the pro's zone, the API offers start times. */
const HORIZON_DAYS = 30

interface DayCalendarProps {
  /** The days with free start times, in order, dated in the pro's zone. */
  days: { date: string; starts: string[] }[]
  /** The chosen day, one of `days`. */
  selected: string | undefined
  onSelect: (date: string) => void
  /** The pro's zone, which decides what "today" is. */
  timeZone: string
  className?: string
}

/**
 * Every bookable day at once: whole weeks, Monday first, from this week to the last the API offers,
 * with the free days to pick from. The ARIA date grid pattern, with one tab stop, arrows, Home,
 * End, Page Up and Page Down. Dates stay YYYY-MM-DD strings throughout, so the browser's time zone
 * never shifts one.
 */
export function DayCalendar({ days, selected, onSelect, timeZone, className }: DayCalendarProps) {
  const titleId = useId()
  const grid = useRef<HTMLTableElement>(null)
  const counts = new Map(days.map((day) => [day.date, day.starts.length]))
  // Held while the calendar shows, so its rows never change under someone's finger.
  const [today] = useState(() => localDate(new Date(), timeZone))
  const { first, last, weeks } = calendarWindow(today, days)

  // Where the keys or a press have taken the tab stop since a day was last chosen.
  const [browsed, setBrowsed] = useState<{ from: string | undefined; date: string } | null>(null)
  if (browsed && browsed.from !== selected) setBrowsed(null)
  const cursor =
    browsed && browsed.from === selected ? browsed.date : (selected ?? days[0]?.date ?? today)

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const target = keyTarget(event.key, cursor, first, last)
    if (!target) return
    event.preventDefault()
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus()
  }

  return (
    <div className={className}>
      <p id={titleId} className="font-semibold leading-7">
        {rangeTitle(first, last)}
      </p>
      <table
        ref={grid}
        role="grid"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="w-full table-fixed border-collapse"
      >
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th
                key={name}
                scope="col"
                abbr={name}
                className="h-6 p-0 font-medium text-muted-foreground text-xs"
              >
                {name.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                const number = Number(date.slice(8))
                // A stepped rule runs between two months: over the new one's first seven days,
                // and down the side of its 1st.
                const newMonth = monthOf(date) !== monthOf(first)
                const edge = cn(
                  'h-11 p-0',
                  newMonth && number <= 7 && 'border-input border-t',
                  newMonth && number === 1 && date !== week[0] && 'border-input border-l'
                )
                if (date < first || date > last) return <td key={date} className={edge} />
                const count = counts.get(date) ?? 0
                const chosen = date === selected
                return (
                  <td key={date} aria-selected={chosen || undefined} className={edge}>
                    <button
                      type="button"
                      data-date={date}
                      tabIndex={date === cursor ? 0 : -1}
                      aria-label={`${longDate(date, 'numeric')}, ${freeTimes(count)}`}
                      aria-current={date === today ? 'date' : undefined}
                      // Not `disabled`: the keys walk through every day.
                      aria-disabled={count ? undefined : true}
                      onClick={() => {
                        if (!count || chosen) return
                        setBrowsed(null)
                        onSelect(date)
                      }}
                      onFocus={() => setBrowsed({ from: selected, date })}
                      className={cn(
                        // The button fills the cell, so the gap between tiles is still a target.
                        'group block h-11 w-full p-0.5 outline-none',
                        count ? 'cursor-pointer' : 'cursor-default'
                      )}
                    >
                      <span
                        className={cn(
                          'relative flex size-full items-center justify-center rounded-lg border text-sm tabular-nums transition-colors group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50',
                          // The 1st carries its month's name, and has to fit a narrow cell.
                          number === 1 && 'whitespace-nowrap text-xs',
                          chosen
                            ? cn(CHOSEN_TILE, 'font-bold')
                            : count
                              ? cn(
                                  FREE_TILE,
                                  'font-semibold group-hover:border-success group-focus-visible:border-ring'
                                )
                              : 'border-transparent text-muted-foreground/70'
                        )}
                      >
                        {number === 1 ? `1 ${shortMonth(date)}` : number}
                        {date === today ? (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-1 size-1 rounded-full bg-current"
                          />
                        ) : null}
                      </span>
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The calendar's shape while free times load, at its exact height. */
export function DayCalendarSkeleton({
  timeZone,
  className,
}: {
  timeZone: string
  className?: string
}) {
  const { weeks } = calendarWindow(localDate(new Date(), timeZone), [])
  return (
    <Skeleton
      className={cn('rounded-xl', className)}
      // The title and weekday names, then 2.75rem a week.
      style={{ height: `${3.25 + weeks.length * 2.75}rem` }}
    />
  )
}

/**
 * The first and last days that get a cell, and the whole weeks holding them: today and the API's
 * horizon. A free day outside those widens them rather than being lost, as can happen once an open
 * page passes midnight, or with a browser clock that's off.
 */
function calendarWindow(today: string, days: { date: string }[]) {
  const horizon = addDays(today, HORIZON_DAYS)
  const earliest = days[0]?.date ?? today
  const latest = days.at(-1)?.date ?? horizon
  const first = earliest < today ? earliest : today
  const last = latest > horizon ? latest : horizon
  const weeks: string[][] = []
  for (let monday = addDays(first, -weekdayOf(first)); monday <= last; ) {
    const start = monday
    weeks.push(WEEKDAYS.map((_, column) => addDays(start, column)))
    monday = addDays(monday, 7)
  }
  return { first, last, weeks }
}

/** The day a key moves to from `from`, never leaving the grid; undefined for other keys. */
function keyTarget(key: string, from: string, first: string, last: string): string | undefined {
  const inside = (date: string) => date >= first && date <= last
  const step = (by: number) => (inside(addDays(from, by)) ? addDays(from, by) : from)
  /** Four weeks on or back, or as many as there are, staying on the same weekday. */
  const page = (direction: 1 | -1) =>
    [4, 3, 2, 1].map((weeks) => addDays(from, direction * weeks * 7)).find(inside) ?? from

  switch (key) {
    case 'ArrowLeft':
      return step(-1)
    case 'ArrowRight':
      return step(1)
    case 'ArrowUp':
      return step(-7)
    case 'ArrowDown':
      return step(7)
    case 'Home': {
      const monday = addDays(from, -weekdayOf(from))
      return monday < first ? first : monday
    }
    case 'End': {
      const sunday = addDays(from, 6 - weekdayOf(from))
      return sunday > last ? last : sunday
    }
    case 'PageUp':
      return page(-1)
    case 'PageDown':
      return page(1)
    default:
      return undefined
  }
}

function freeTimes(count: number): string {
  if (count === 0) return 'no free times'
  return count === 1 ? '1 free time' : `${count} free times`
}

const monthOf = (date: string) => date.slice(0, 7)

/** 0 for Monday to 6 for Sunday. */
function weekdayOf(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7
}

function formatMonth(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`)
  )
}

/** "Jan". */
const shortMonth = (date: string) => formatMonth(date, { month: 'short' })

/** "December 2026", "March to April 2027" or "December 2026 to January 2027". */
function rangeTitle(first: string, last: string): string {
  const to = formatMonth(last, { month: 'long', year: 'numeric' })
  if (monthOf(first) === monthOf(last)) return to
  const sameYear = first.slice(0, 4) === last.slice(0, 4)
  const from = formatMonth(first, { month: 'long', year: sameYear ? undefined : 'numeric' })
  return `${from} to ${to}`
}
