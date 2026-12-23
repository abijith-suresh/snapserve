import type { UseInfiniteQueryResult } from '@tanstack/react-query'
import { type ReactNode, useId, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { localDate } from '@/features/discovery/format'
import { cn } from '@/lib/utils'
import { type Booking, type BookingViewer, useBookingGroup } from './api'
import { ComingRow, PastRow, WaitingRow } from './booking-row'
import { dayHeading } from './format'
import { useBookingControls } from './use-booking-controls'

/** What this module needs of one group's paged query. */
type Group = Pick<
  UseInfiniteQueryResult,
  | 'isPending'
  | 'isError'
  | 'isFetching'
  | 'isFetchingNextPage'
  | 'hasNextPage'
  | 'fetchNextPage'
  | 'refetch'
> & { items: Booking[]; total: number }

function useGroup(group: Parameters<typeof useBookingGroup>[0]): Group {
  const query = useBookingGroup(group)
  return {
    ...query,
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    total: query.data?.pages.at(-1)?.totalItems ?? 0,
  }
}

/** Loaded and nothing in it, as opposed to not loaded or failed. */
function isEmpty(group: Group): boolean {
  return !group.isPending && !group.isError && group.items.length === 0
}

const HEADING =
  'rounded-sm font-semibold text-title outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'
const LIST = 'mt-2 divide-y'

export function ListsLoading() {
  return (
    <div role="status" className="mt-8 grid gap-3">
      <span className="sr-only">Loading your bookings</span>
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
    </div>
  )
}

/** One line per failure, with the way to try again; what did load stays on the page. */
function LoadError({ groups }: { groups: Group[] }) {
  const failed = groups.filter((group) => group.isError && group.items.length === 0)
  if (failed.length === 0) return null
  return (
    <div role="alert" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <p>Your bookings couldn’t be loaded. Check your connection.</p>
      <Button
        variant="outline"
        className="h-11"
        disabled={failed.some((group) => group.isFetching)}
        onClick={() => failed.forEach((group) => void group.refetch())}
      >
        Try again
      </Button>
    </div>
  )
}

function ShowMore({ group, what }: { group: Group; what: string }) {
  if (!group.hasNextPage) return null
  return (
    <Button
      variant="outline"
      className="mt-3 mr-3 h-11"
      disabled={group.isFetchingNextPage}
      onClick={() => void group.fetchNextPage()}
    >
      {group.isFetchingNextPage ? 'Loading…' : `Show more ${what}`}
    </Button>
  )
}

/** Confirmed jobs still to come, under the day each falls on. */
function ComingUp({ group, viewer }: { group: Group; viewer: BookingViewer }) {
  const days: { date: string; heading: string; jobs: Booking[] }[] = []
  for (const booking of group.items) {
    const date = localDate(new Date(booking.scheduledStart), booking.timeZone)
    const last = days.at(-1)
    if (last?.date === date) last.jobs.push(booking)
    else {
      const heading = dayHeading(booking.scheduledStart, booking.timeZone)
      days.push({ date, heading, jobs: [booking] })
    }
  }
  return (
    <>
      {days.map((day) => (
        <div key={day.date} className="mt-4">
          <h3 className="text-muted-foreground text-sm">{day.heading}</h3>
          <ul className="divide-y">
            {day.jobs.map((booking) => (
              <li key={booking.id}>
                <ComingRow booking={booking} viewer={viewer} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      <LoadError groups={[group]} />
      <ShowMore group={group} what="jobs" />
    </>
  )
}

function Section({
  title,
  heading,
  children,
}: {
  title: string
  heading?: React.Ref<HTMLHeadingElement>
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id}>
      <h2 ref={heading} id={id} tabIndex={-1} className={HEADING}>
        {title}
      </h2>
      {children}
    </section>
  )
}

/**
 * The pro's open work: what needs them (requests by start time, then passed jobs to mark
 * completed), then what's coming. `extra` is one more thing that needs them, and `loading` holds
 * the lists back until the page has all it shows, so nothing is pushed down as answers arrive.
 */
export function ProOpenJobs({ extra, loading }: { extra?: ReactNode; loading?: boolean }) {
  const requested = useGroup('REQUESTED')
  const toComplete = useGroup('TO_COMPLETE')
  const upcoming = useGroup('UPCOMING')
  const { controls, notice, dialog } = useBookingControls()
  // Stays on the page whatever leaves the list, so it can take the focus of a row that went.
  const heading = useRef<HTMLHeadingElement>(null)
  const actions = { controls, focusAfter: heading }

  if (loading || requested.isPending || toComplete.isPending || upcoming.isPending) {
    return <ListsLoading />
  }

  const waiting = [...requested.items, ...toComplete.items]
  const nothingNeeded = isEmpty(requested) && isEmpty(toComplete) && !extra
  return (
    <div className="mt-8">
      {notice}
      {dialog}
      <div className="grid gap-10">
        <Section title="Needs you" heading={heading}>
          <LoadError groups={[requested, toComplete]} />
          {nothingNeeded ? (
            <p className="mt-3 text-muted-foreground">
              {isEmpty(upcoming)
                ? 'No requests or jobs right now.'
                : 'Nothing needs you right now.'}
            </p>
          ) : (
            <ul className={LIST}>
              {waiting.map((booking) => (
                <li key={booking.id}>
                  <WaitingRow booking={booking} viewer="PROVIDER" actions={actions} />
                </li>
              ))}
              {extra ? <li>{extra}</li> : null}
            </ul>
          )}
          <ShowMore group={requested} what="requests" />
          <ShowMore group={toComplete} what="jobs to complete" />
        </Section>
        {isEmpty(upcoming) && nothingNeeded ? null : (
          <Section title="Coming up">
            {isEmpty(upcoming) ? (
              <p className="mt-3 text-muted-foreground">No jobs coming up.</p>
            ) : (
              <ComingUp group={upcoming} viewer="PROVIDER" />
            )}
          </Section>
        )}
      </div>
    </div>
  )
}

/** The customer's open bookings: the jobs that are on, then the requests still unanswered. */
export function CustomerOpenBookings() {
  const upcoming = useGroup('UPCOMING')
  const requested = useGroup('REQUESTED')

  if (upcoming.isPending || requested.isPending) return <ListsLoading />

  if (isEmpty(upcoming) && isEmpty(requested)) {
    return (
      <div className="mt-8 flex flex-col items-start gap-4">
        <p className="text-muted-foreground">Nothing coming up.</p>
        <Button asChild size="lg">
          <Link to="/pros">Find a pro</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="mt-8 grid gap-10">
      <LoadError groups={[upcoming, requested]} />
      {upcoming.items.length > 0 ? (
        <Section title="Coming up">
          <ComingUp group={upcoming} viewer="CUSTOMER" />
        </Section>
      ) : null}
      {requested.items.length > 0 ? (
        <Section title="Waiting for an answer">
          <ul className={LIST}>
            {requested.items.map((booking) => (
              <li key={booking.id}>
                <WaitingRow booking={booking} viewer="CUSTOMER" />
              </li>
            ))}
          </ul>
          <ShowMore group={requested} what="requests" />
        </Section>
      ) : null}
    </div>
  )
}

function PastBookings({ viewer }: { viewer: BookingViewer }) {
  const past = useGroup('PAST')
  if (past.isPending) return <ListsLoading />
  return (
    <section aria-label="Past bookings" className="mt-6">
      <LoadError groups={[past]} />
      {isEmpty(past) ? (
        <p className="mt-2 text-muted-foreground">No past bookings.</p>
      ) : (
        <ul className="divide-y">
          {past.items.map((booking) => (
            <li key={booking.id}>
              <PastRow booking={booking} viewer={viewer} />
            </li>
          ))}
        </ul>
      )}
      <ShowMore group={past} what="past bookings" />
    </section>
  )
}

const TABS = [
  { label: 'Upcoming', search: '', past: false },
  { label: 'Past', search: '?tab=past', past: true },
]

/** A bookings page's two views, with the chosen one in the address. */
export function BookingTabs({ viewer, open }: { viewer: BookingViewer; open: ReactNode }) {
  const past = useSearchParams()[0].get('tab') === 'past'
  return (
    <>
      <nav aria-label="Which bookings" className="mt-6 flex gap-6 border-b">
        {TABS.map((tab) => (
          <Link
            key={tab.label}
            to={{ search: tab.search }}
            aria-current={tab.past === past ? 'page' : undefined}
            className={cn(
              '-mb-px inline-flex min-h-11 min-w-11 items-center rounded-t-sm border-b-2 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              tab.past === past
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {past ? <PastBookings viewer={viewer} /> : open}
    </>
  )
}
