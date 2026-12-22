import { CalendarCheck, CalendarPlus, History, Hourglass } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { useBookingGroup } from '@/features/booking/api'
import { BookingGroupSection, CustomerBookingRow } from '@/features/booking/booking-group'
import { useSignedInAccount } from './use-signed-in-account'

const GROUPS = [
  {
    group: 'UPCOMING',
    title: 'Upcoming',
    icon: CalendarCheck,
    emptyTitle: 'Nothing coming up',
    emptyBody: 'Once a pro accepts a request, the job shows here.',
  },
  {
    group: 'REQUESTED',
    title: 'Requested',
    icon: Hourglass,
    emptyTitle: 'No requests waiting',
    emptyBody: 'Requests you send wait here for the pro’s answer.',
  },
  {
    group: 'PAST',
    title: 'Past',
    icon: History,
    emptyTitle: 'No past bookings yet',
    emptyBody: 'Finished, declined, cancelled and expired bookings are kept here.',
  },
] as const

/** The customer's home: their bookings and where each one stands. */
export function CustomerBookingsPage() {
  const account = useSignedInAccount()
  const upcoming = useBookingGroup('UPCOMING')
  const requested = useBookingGroup('REQUESTED')
  const past = useBookingGroup('PAST')
  // Only a brand-new customer gets the one big invitation instead of three empty groups.
  const none = [upcoming, requested, past].every((query) => query.data?.pages[0]?.totalItems === 0)

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 lg:py-16">
      <title>Your bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Your bookings</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        Hi {account.displayName}. Requests you send, and the pro’s answer, show up here.
      </p>

      {none ? (
        <EmptyState
          className="mt-10"
          icon={CalendarPlus}
          title="No bookings yet"
          description={
            <p>Find a pro for the job, pick a time that suits you, and send them a request.</p>
          }
          actions={
            <Button asChild>
              <Link to="/pros">Find a pro</Link>
            </Button>
          }
        />
      ) : (
        <div className="mt-10 grid gap-10">
          {GROUPS.map(({ emptyBody, ...group }) => (
            <BookingGroupSection key={group.group} {...group} emptyBody={<p>{emptyBody}</p>}>
              {(booking) => <CustomerBookingRow booking={booking} />}
            </BookingGroupSection>
          ))}
        </div>
      )}
    </div>
  )
}
