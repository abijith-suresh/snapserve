import { CalendarOff, UserRound, UserX } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'

/** The booking flow's single column, and its page title. */
export function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-xl px-5 pt-4 pb-16 sm:box-content sm:px-8 lg:pt-8 lg:pb-24">
      <title>{title}</title>
      {children}
    </div>
  )
}

export function CustomersOnly({ proId }: { proId: string }) {
  return (
    <Shell title="Booking is for customers | SnapServe">
      <EmptyState
        titleAs="h1"
        icon={UserRound}
        title="Booking is for customer accounts"
        description={<p>Sign up as a customer to book a pro.</p>}
        actions={
          <Button asChild variant="outline">
            <Link to={`/pros/${proId}`}>Back to the pro’s page</Link>
          </Button>
        }
      />
    </Shell>
  )
}

export function NotTakingBookings({ proId }: { proId: string }) {
  return (
    <Shell title="Not taking bookings | SnapServe">
      <EmptyState
        titleAs="h1"
        icon={CalendarOff}
        title="Not taking bookings right now"
        actions={
          <>
            <Button asChild>
              <Link to="/pros">Find another pro</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`/pros/${proId}`}>Back to profile</Link>
            </Button>
          </>
        }
      />
    </Shell>
  )
}

export function NotListed() {
  return (
    <Shell title="Pro not found | SnapServe">
      <EmptyState
        titleAs="h1"
        icon={UserX}
        title="This pro isn’t listed"
        description={<p>They may have paused their services, or the link may be wrong.</p>}
        actions={
          <Button asChild>
            <Link to="/pros">Find a pro</Link>
          </Button>
        }
      />
    </Shell>
  )
}

export function BookSkeleton() {
  return (
    <Shell title="Book a pro | SnapServe">
      <div role="status" className="space-y-5">
        <span className="sr-only">Loading the booking page</span>
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    </Shell>
  )
}
