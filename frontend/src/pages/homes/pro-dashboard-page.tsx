import {
  CalendarCheck,
  CalendarClock,
  CheckCheck,
  CircleAlert,
  Inbox,
  MapPin,
  ReceiptText,
  UserRound,
} from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useBookingCounts } from '@/features/booking/api'
import { BookingGroupSection, ProJobCard } from '@/features/booking/booking-group'
import { useBookingControls } from '@/features/booking/use-booking-controls'
import {
  type ProviderProfile,
  useMyOfferings,
  useMyProfile,
  useMyWorkingHours,
} from '@/features/pro/api'
import { ApprovalNotice } from '@/features/pro/approval-notice'
import { summarizeHours } from '@/features/pro/hours'
import { QueryState } from '@/features/pro/query-state'
import { useMyReviews } from '@/features/review/api'
import { cn } from '@/lib/utils'

/**
 * The pro's home, behind the onboarding gate and built to run a day from a phone: requests to
 * answer, jobs to wrap up and what's coming, then whether customers can find them.
 */
export function ProDashboardPage() {
  const profile = useMyProfile()

  return (
    <QueryState query={profile} title="Dashboard">
      {(data) => <Dashboard profile={data} />}
    </QueryState>
  )
}

function Dashboard({ profile }: { profile: ProviderProfile }) {
  const offerings = useMyOfferings()
  const hours = useMyWorkingHours()
  const active = offerings.data?.filter((offering) => offering.active).length
  const listed = profile.publiclyVisible
  const allPaused = active === 0
  // Until then ApprovalNotice says why nobody can find them, not the listing below.
  const approved = profile.approval === 'APPROVED'
  const noHours = hours.data !== undefined && hours.data.intervals.length === 0
  const cityNames = profile.cities.map((city) => city.name)
  const { controls, notice, dialog } = useBookingControls()
  const title = useRef<HTMLHeadingElement>(null)

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-16">
      <title>Dashboard | SnapServe</title>
      <h1
        ref={title}
        tabIndex={-1}
        className="rounded-sm font-bold text-headline outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Hi {profile.displayName}
      </h1>
      <ApprovalNotice profile={profile} />
      <Summary />
      {noHours ? (
        <p
          role="status"
          className="mt-6 flex items-start gap-3 rounded-lg bg-signal-soft px-4 py-3 text-signal-foreground text-sm"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            You haven’t set any working hours, so customers can’t book you.{' '}
            <Link to="/pro/hours" className="font-semibold underline underline-offset-2">
              Set your hours
            </Link>
          </span>
        </p>
      ) : null}

      <div className="mt-8">
        {notice}
        {dialog}
        <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-6">
          <BookingGroupSection
            group="REQUESTED"
            title="New requests"
            icon={Inbox}
            emptyTitle="No requests waiting"
            emptyBody={<p>New booking requests land here for you to accept or decline.</p>}
          >
            {(booking, heading) => (
              <ProJobCard booking={booking} controls={controls} focusAfter={heading} />
            )}
          </BookingGroupSection>
          <div className="grid gap-10">
            <BookingGroupSection
              group="TO_COMPLETE"
              title="To wrap up"
              icon={CheckCheck}
              emptyTitle="Nothing to wrap up"
              emptyBody={null}
              hideWhenEmpty={{ fallback: title }}
            >
              {(booking, heading) => (
                <ProJobCard booking={booking} controls={controls} focusAfter={heading} />
              )}
            </BookingGroupSection>
            <BookingGroupSection
              group="UPCOMING"
              title="Upcoming jobs"
              icon={CalendarCheck}
              emptyTitle="No upcoming jobs"
              emptyBody={<p>Requests you accept show here, soonest first.</p>}
            >
              {(booking, heading) => (
                <ProJobCard booking={booking} controls={controls} focusAfter={heading} />
              )}
            </BookingGroupSection>
          </div>
        </div>
      </div>

      <Reviews />

      <section
        aria-labelledby="listing-heading"
        className="mt-12 rounded-2xl border bg-card p-6 shadow-xs sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="listing-heading" className="font-semibold text-title">
            Your listing
          </h2>
          {!approved ? null : listed && noHours ? (
            <Badge variant="signal">Can’t be booked</Badge>
          ) : listed ? (
            <Badge variant="success">Listed</Badge>
          ) : (
            <Badge variant="signal">Not listed</Badge>
          )}
        </div>
        {approved ? (
          <p className="mt-2 text-muted-foreground">
            {listed
              ? 'Customers can find you and see your services.'
              : 'Customers can’t find you while every service is paused.'}
          </p>
        ) : null}
        <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          <Fact icon={ReceiptText} term="Services">
            {active === undefined ? '…' : active === 0 ? 'All paused' : `${active} bookable`}
          </Fact>
          <Fact icon={MapPin} term="Cities">
            {cityNames.join(', ')}
          </Fact>
          <Fact icon={CalendarClock} term="Working hours">
            {hours.data === undefined ? '…' : summarizeHours(hours.data)}
          </Fact>
          <Fact icon={UserRound} term="Headline">
            {profile.headline}
          </Fact>
        </dl>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg" variant={allPaused ? 'default' : 'outline'}>
            <Link to="/pro/services">{allPaused ? 'Resume a service' : 'Manage services'}</Link>
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link to="/pro/hours">Edit hours</Link>
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link to="/pro/profile">Edit profile</Link>
          </Button>
        </div>
      </section>
    </div>
  )
}

/** The way to the pro's reviews, saying how many still wait for an answer. */
function Reviews() {
  const waiting = useMyReviews({ needsReply: true }).data?.pages[0]?.totalItems
  return (
    <section
      aria-labelledby="reviews-heading"
      className={cn(
        'mt-12 flex flex-col gap-4 rounded-2xl border bg-card p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-8',
        waiting && 'border-signal'
      )}
    >
      <div>
        <h2 id="reviews-heading" className="font-semibold text-title">
          Reviews
        </h2>
        <p className="mt-1 text-muted-foreground">
          {waiting
            ? `${waiting} ${waiting === 1 ? 'review is' : 'reviews are'} waiting for your reply.`
            : 'What customers said about your jobs, and your replies.'}
        </p>
      </div>
      <Button asChild size="lg" variant={waiting ? 'default' : 'outline'}>
        <Link to="/pro/reviews">{waiting ? 'Reply to reviews' : 'See your reviews'}</Link>
      </Button>
    </section>
  )
}

/** The day at a glance, from the same counts the lists are refreshed with. */
function Summary() {
  const counts = useBookingCounts().data
  if (!counts)
    return <p className="mt-3 text-lead text-muted-foreground">Your jobs, at a glance.</p>
  const parts = [
    counts.requested
      ? `${counts.requested} ${counts.requested === 1 ? 'request' : 'requests'} to answer`
      : null,
    counts.awaitingCompletion
      ? `${counts.awaitingCompletion} ${counts.awaitingCompletion === 1 ? 'job' : 'jobs'} to wrap up`
      : null,
    counts.upcoming
      ? `${counts.upcoming} upcoming ${counts.upcoming === 1 ? 'job' : 'jobs'}`
      : null,
  ].filter(Boolean)
  return (
    <p className="mt-3 text-lead text-muted-foreground">
      {parts.length > 0 ? parts.join(' · ') : 'Nothing needs you right now.'}
    </p>
  )
}

function Fact({
  icon: Icon,
  term,
  children,
}: {
  icon: typeof MapPin
  term: string
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 gap-3">
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <dt className="text-muted-foreground text-sm">{term}</dt>
        <dd className="mt-0.5 break-words font-medium">{children}</dd>
      </div>
    </div>
  )
}
