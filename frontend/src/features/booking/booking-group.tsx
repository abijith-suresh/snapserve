import type { UseInfiniteQueryResult } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { type ReactNode, type RefObject, useId, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { type Booking, type BookingGroup, type BookingViewer, useBookingGroup } from './api'
import type { BookingControls } from './booking-actions'
import { BookingRow } from './booking-row'
import { useBookingControls } from './use-booking-controls'

/** How many confirmed jobs the pro's dashboard looks ahead to. */
export const NEXT_JOBS = 3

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
> & { items: Booking[] }

function useGroup(group: BookingGroup, size?: number): Group {
  const query = useBookingGroup(group, size)
  return { ...query, items: query.data?.pages.flatMap((page) => page.items) ?? [] }
}

/** Loaded and nothing in it, as opposed to not loaded or failed. */
function isEmpty(group: Group): boolean {
  return !group.isPending && !group.isError && group.items.length === 0
}

const HEADING =
  'rounded-sm font-semibold text-title outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50'

function ListsLoading() {
  return (
    <div role="status" className="mt-8 grid gap-3">
      <span className="sr-only">Loading your bookings</span>
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-24 rounded-2xl" />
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

function Rows({
  bookings,
  viewer,
  as,
  actions,
  children,
}: {
  bookings: Booking[]
  viewer: BookingViewer
  as?: 'h2' | 'h3'
  actions?: { controls: BookingControls; focusAfter: RefObject<HTMLElement | null> }
  /** Rows of another kind, after the bookings. */
  children?: ReactNode
}) {
  return (
    <ul className="mt-3 grid gap-3 first:mt-0">
      {bookings.map((booking) => (
        <li key={booking.id}>
          <BookingRow booking={booking} viewer={viewer} as={as} actions={actions} />
        </li>
      ))}
      {children}
    </ul>
  )
}

/** Everything not over yet, in one list by date. The pro can answer and complete from it. */
function UpcomingBookings({ viewer }: { viewer: BookingViewer }) {
  const open = useGroup('OPEN')
  const { controls, notice, dialog } = useBookingControls()
  // Stays on the page whatever leaves the list, so it can take the focus of a button that went.
  const region = useRef<HTMLElement>(null)
  if (open.isPending) return <ListsLoading />
  const isPro = viewer === 'PROVIDER'

  return (
    <section
      ref={region}
      tabIndex={-1}
      aria-label="Upcoming bookings"
      className="mt-8 rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {notice}
      {dialog}
      <LoadError groups={[open]} />
      {isEmpty(open) ? (
        isPro ? (
          <p className="text-muted-foreground">No requests or jobs right now.</p>
        ) : (
          <div className="flex flex-col items-start gap-4">
            <p className="text-muted-foreground">Nothing coming up.</p>
            <Button asChild size="lg">
              <Link to="/pros">Find a pro</Link>
            </Button>
          </div>
        )
      ) : (
        <Rows
          bookings={open.items}
          viewer={viewer}
          as="h2"
          actions={isPro ? { controls, focusAfter: region } : undefined}
        />
      )}
      <ShowMore group={open} what="bookings" />
    </section>
  )
}

function PastBookings({ viewer }: { viewer: BookingViewer }) {
  const past = useGroup('PAST')
  if (past.isPending) return <ListsLoading />
  return (
    <section aria-label="Past bookings" className="mt-8">
      <LoadError groups={[past]} />
      {isEmpty(past) ? (
        <p className="text-muted-foreground">No past bookings.</p>
      ) : (
        <Rows bookings={past.items} viewer={viewer} as="h2" />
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
export function BookingTabs({ viewer }: { viewer: BookingViewer }) {
  const past = useSearchParams()[0].get('tab') === 'past'
  return (
    <>
      <nav aria-label="Which bookings" className="mt-8 flex gap-6 border-b">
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
      {past ? <PastBookings viewer={viewer} /> : <UpcomingBookings viewer={viewer} />}
    </>
  )
}

/**
 * The pro's dashboard lists: what needs them (requests by start time, then passed jobs to mark
 * completed), then the next few confirmed jobs. `extra` is one more thing that needs them, and
 * `loading` holds the lists back until the page has all it shows, so nothing is pushed down as
 * answers arrive.
 */
export function ProWork({ extra, loading }: { extra?: ReactNode; loading?: boolean }) {
  const requested = useGroup('REQUESTED')
  const toComplete = useGroup('TO_COMPLETE')
  const next = useGroup('UPCOMING', NEXT_JOBS)
  const { controls, notice, dialog } = useBookingControls()
  // Stays on the page whatever leaves the list, so it can take the focus of a row that went.
  const heading = useRef<HTMLHeadingElement>(null)
  const needsId = useId()
  const nextId = useId()
  const actions = { controls, focusAfter: heading }

  if (loading || requested.isPending || toComplete.isPending || next.isPending) {
    return <ListsLoading />
  }

  const waiting = [...requested.items, ...toComplete.items]
  const nothingNeeded = isEmpty(requested) && isEmpty(toComplete) && !extra
  return (
    <div className="mt-8 grid gap-10">
      {notice}
      {dialog}
      <section aria-labelledby={needsId}>
        <h2 ref={heading} id={needsId} tabIndex={-1} className={HEADING}>
          Needs you
        </h2>
        <LoadError groups={[requested, toComplete]} />
        {nothingNeeded ? (
          <p className="mt-3 text-muted-foreground">
            {isEmpty(next) ? 'No requests or jobs right now.' : 'Nothing needs you right now.'}
          </p>
        ) : (
          <Rows bookings={waiting} viewer="PROVIDER" actions={actions}>
            {extra ? <li>{extra}</li> : null}
          </Rows>
        )}
        <ShowMore group={requested} what="requests" />
        <ShowMore group={toComplete} what="jobs to complete" />
      </section>
      {isEmpty(next) && nothingNeeded ? null : (
        <section aria-labelledby={nextId}>
          <div className="flex items-center justify-between gap-4">
            <h2 id={nextId} className={HEADING}>
              Next jobs
            </h2>
            <Link
              to="/pro/bookings"
              className="inline-flex min-h-11 items-center gap-1 rounded-sm font-semibold text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              All bookings
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
          <LoadError groups={[next]} />
          {isEmpty(next) ? (
            <p className="mt-3 text-muted-foreground">No jobs coming up.</p>
          ) : (
            <Rows bookings={next.items} viewer="PROVIDER" />
          )}
        </section>
      )}
    </div>
  )
}
