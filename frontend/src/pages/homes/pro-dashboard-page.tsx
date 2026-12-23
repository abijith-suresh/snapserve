import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ProOpenJobs } from '@/features/booking/booking-group'
import {
  type ProviderProfile,
  useMyOfferings,
  useMyProfile,
  useMyWorkingHours,
} from '@/features/pro/api'
import { ApprovalNotice } from '@/features/pro/approval-notice'
import { QueryState } from '@/features/pro/query-state'
import { useMyReviews } from '@/features/review/api'

/**
 * The pro's home, behind the onboarding gate and built to decide from on a phone: anything that
 * stops bookings, then what needs them, then what's coming.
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
  const reviews = useMyReviews({ needsReply: true })
  const waiting = reviews.data?.pages[0]?.totalItems
  const loading = offerings.isPending || hours.isPending || reviews.isPending

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Dashboard | SnapServe</title>
      <h1 className="font-bold text-headline">Dashboard</h1>
      {/* One problem at a time, the biggest first: the admin's review, then hours, then services. */}
      <ApprovalNotice profile={profile} />
      {profile.approval !== 'APPROVED' || loading ? null : hours.data?.intervals.length === 0 ? (
        <Blocker to="/settings/hours" action="Set your hours">
          You have no working hours, so customers can’t book you.
        </Blocker>
      ) : offerings.data?.every((offering) => !offering.active) ? (
        <Blocker to="/settings/services" action="Resume a service">
          All your services are paused, so customers can’t find you.
        </Blocker>
      ) : null}
      <ProOpenJobs
        loading={loading}
        extra={
          waiting ? (
            <Link
              to="/pro/reviews"
              className="-mx-3 flex min-h-14 items-center justify-between gap-3 rounded-lg px-3 py-3 font-semibold outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {waiting === 1
                ? '1 review is waiting for your reply'
                : `${waiting} reviews are waiting for your reply`}
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          ) : null
        }
      />
    </div>
  )
}

/** A problem that stops bookings, with the way to fix it. */
function Blocker({ to, action, children }: { to: string; action: string; children: ReactNode }) {
  return (
    <p role="status" className="mt-4 text-signal-foreground">
      <span className="font-semibold">{children}</span>{' '}
      <Link
        to={to}
        className="inline-block rounded-sm py-2.5 font-semibold text-primary underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {action}
      </Link>
    </p>
  )
}
