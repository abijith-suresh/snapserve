import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react'
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { addDays, localDate, longDate } from '@/features/discovery/format'
import { cn } from '@/lib/utils'

/** How something free to pick looks, a day or a start time, and how it looks once chosen. */
export const FREE_TILE = 'border-success/30 bg-success-soft text-success hover:border-success'
export const CHOSEN_TILE = 'border-primary bg-primary text-primary-foreground shadow-sm'

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
/** Six weeks hold any month, so the grid is the same height whichever one shows. */
const WEEKS = [0, 1, 2, 3, 4, 5]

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
 * A month of days, Monday first, with the free ones to pick from: the ARIA date grid pattern, with
 * one tab stop, arrows, Home, End, Page Up and Page Down. It only moves between months that have
 * free days. Dates stay YYYY-MM-DD strings throughout, so the browser's time zone never shifts one.
 */
export function DayCalendar({ days, selected, onSelect, timeZone, className }: DayCalendarProps) {
  const titleId = useId()
  const grid = useRef<HTMLTableElement>(null)
  const counts = new Map(days.map((day) => [day.date, day.starts.length]))
  const today = localDate(new Date(), timeZone)
  const home = selected ?? days[0]?.date ?? today
  const free = [...new Set(days.map((day) => monthOf(day.date)))]
  const months = free.length ? free : [monthOf(home)]

  // Where the person has looked since choosing a day. Another choice brings its own month up.
  const [browsed, setBrowsed] = useState<{ from: string | undefined; date: string } | null>(null)
  if (browsed && browsed.from !== selected) setBrowsed(null)
  // The day holding the grid's one tab stop; its month is the one shown.
  const cursor =
    browsed && browsed.from === selected && months.includes(monthOf(browsed.date))
      ? browsed.date
      : home
  const month = monthOf(cursor)
  const previous = months.filter((item) => item < month).at(-1)
  const next = months.find((item) => item > month)
  const browse = (date: string) => setBrowsed({ from: selected, date })

  /** Turns to a month, with the tab stop on the chosen day if it's there, else its first free one. */
  const show = (target: string) => {
    const date =
      selected && monthOf(selected) === target
        ? selected
        : days.find((day) => monthOf(day.date) === target)?.date
    if (date) browse(date)
  }

  // Focus follows the keys, once the day they lead to is on screen.
  const wantsFocus = useRef(false)
  useLayoutEffect(() => {
    if (!wantsFocus.current) return
    wantsFocus.current = false
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${cursor}"]`)?.focus()
  })
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const target = keyTarget(event.key, cursor, months)
    if (!target) return
    event.preventDefault()
    if (target === cursor) return
    wantsFocus.current = true
    browse(target)
  }

  const lead = weekdayOf(`${month}-01`)
  const length = daysIn(month)

  return (
    <div className={className}>
      <div className="flex h-11 items-center justify-between gap-2">
        <p id={titleId} aria-live="polite" className="font-semibold">
          {monthTitle(month)}
        </p>
        <div className="flex">
          <MonthButton label="Previous month" icon={ChevronLeft} month={previous} onShow={show} />
          <MonthButton label="Next month" icon={ChevronRight} month={next} onShow={show} />
        </div>
      </div>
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
                className="h-8 p-0 font-medium text-muted-foreground text-xs"
              >
                {name.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WEEKS.map((week) => (
            <tr key={week}>
              {WEEKDAYS.map((name, column) => {
                const number = week * 7 + column - lead + 1
                if (number < 1 || number > length) return <td key={name} className="h-11.5 p-0" />
                const date = `${month}-${pad(number)}`
                const count = counts.get(date) ?? 0
                const chosen = date === selected
                return (
                  <td key={name} aria-selected={chosen || undefined} className="h-11.5 p-0">
                    <button
                      type="button"
                      data-date={date}
                      tabIndex={date === cursor ? 0 : -1}
                      aria-label={`${longDate(date, 'numeric')}, ${freeTimes(count)}`}
                      aria-current={date === today ? 'date' : undefined}
                      // Not `disabled`: the keys walk through every day of the month.
                      aria-disabled={count ? undefined : true}
                      onClick={() => {
                        if (!count || chosen) return
                        setBrowsed(null)
                        onSelect(date)
                      }}
                      onFocus={() => browse(date)}
                      className={cn(
                        // The button fills the cell, so the gap between tiles is still a target.
                        'group block h-11.5 w-full p-px outline-none',
                        count ? 'cursor-pointer' : 'cursor-default'
                      )}
                    >
                      <span
                        className={cn(
                          'relative flex size-full items-center justify-center rounded-lg border text-sm tabular-nums transition-colors group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50',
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
                        {number}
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
export function DayCalendarSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn('h-[22rem] rounded-xl', className)} />
}

function MonthButton({
  label,
  icon: Icon,
  month,
  onShow,
}: {
  label: string
  icon: LucideIcon
  /** The month it leads to; none at either end. */
  month: string | undefined
  onShow: (month: string) => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      // Not `disabled`, which would drop focus on reaching the last month.
      aria-disabled={month ? undefined : true}
      aria-label={label}
      className="size-11 aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent"
      onClick={() => {
        if (month) onShow(month)
      }}
    >
      <Icon aria-hidden="true" className="size-5" />
    </Button>
  )
}

/** The day a key moves to from `from`, staying within `months`; undefined for other keys. */
function keyTarget(key: string, from: string, months: string[]): string | undefined {
  const month = monthOf(from)
  const earlier = months.filter((item) => item < month).at(-1)
  const later = months.find((item) => item > month)

  /** A step of days; past a month with nothing free, to the near end of the next one that has. */
  const step = (by: number) => {
    const to = addDays(from, by)
    if (months.includes(monthOf(to))) return to
    if (by > 0) return later ? `${later}-01` : from
    return earlier ? `${earlier}-${pad(daysIn(earlier))}` : from
  }
  /** The same date in another month, or its last day when it has no such date. */
  const turn = (to: string | undefined) =>
    to ? `${to}-${pad(Math.min(Number(from.slice(8)), daysIn(to)))}` : from
  /** The start or end of the week, cut short where the month beyond can't be shown. */
  const weekEnd = (by: number) => {
    const to = addDays(from, by)
    if (months.includes(monthOf(to))) return to
    return `${month}-${pad(by < 0 ? 1 : daysIn(month))}`
  }

  switch (key) {
    case 'ArrowLeft':
      return step(-1)
    case 'ArrowRight':
      return step(1)
    case 'ArrowUp':
      return step(-7)
    case 'ArrowDown':
      return step(7)
    case 'Home':
      return weekEnd(-weekdayOf(from))
    case 'End':
      return weekEnd(6 - weekdayOf(from))
    case 'PageUp':
      return turn(earlier)
    case 'PageDown':
      return turn(later)
    default:
      return undefined
  }
}

function freeTimes(count: number): string {
  if (count === 0) return 'no free times'
  return count === 1 ? '1 free time' : `${count} free times`
}

const monthOf = (date: string) => date.slice(0, 7)

const pad = (value: number) => String(value).padStart(2, '0')

/** 0 for Monday to 6 for Sunday. */
function weekdayOf(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7
}

function daysIn(month: string): number {
  // Day 0 of the month after is this month's last.
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
}

/** "December 2026". */
function monthTitle(month: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T12:00:00Z`))
}
