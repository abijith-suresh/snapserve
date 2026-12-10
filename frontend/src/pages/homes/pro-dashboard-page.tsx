import {
  CalendarCheck,
  CalendarClock,
  CircleAlert,
  Inbox,
  MapPin,
  ReceiptText,
  UserRound,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  type ProviderProfile,
  useMyOfferings,
  useMyProfile,
  useMyWorkingHours,
} from '@/features/pro/api'
import { summarizeHours } from '@/features/pro/hours'
import { QueryState } from '@/features/pro/query-state'

/**
 * The pro's home, behind the onboarding gate: whether customers can find them, then requests and
 * upcoming jobs.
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
  const noHours = hours.data !== undefined && hours.data.intervals.length === 0
  const cityNames = profile.cities.map((city) => city.name)

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-16">
      <title>Dashboard | SnapServe</title>
      <h1 className="font-bold text-headline">Hi {profile.displayName}</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        {listed
          ? 'Customers can find you and see your services.'
          : 'Customers can’t find you while every service is paused.'}
      </p>

      <section
        aria-labelledby="listing-heading"
        className="mt-10 rounded-2xl border bg-card p-6 shadow-xs sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="listing-heading" className="font-semibold text-title">
            Your listing
          </h2>
          {listed && noHours ? (
            <Badge variant="signal">Can’t be booked</Badge>
          ) : listed ? (
            <Badge variant="success">Listed</Badge>
          ) : (
            <Badge variant="signal">Not listed</Badge>
          )}
        </div>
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
          <Button asChild size="lg" variant={listed ? 'outline' : 'default'}>
            <Link to="/pro/services">{listed ? 'Manage services' : 'Resume a service'}</Link>
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link to="/pro/hours">Edit hours</Link>
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link to="/pro/profile">Edit profile</Link>
          </Button>
        </div>
      </section>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <EmptyState
          icon={Inbox}
          title="No requests waiting"
          description={<p>New booking requests land here for you to accept or decline.</p>}
        />
        <EmptyState
          icon={CalendarCheck}
          title="No upcoming jobs"
          description={<p>Requests you accept show here, soonest first.</p>}
        />
      </div>
    </div>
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
