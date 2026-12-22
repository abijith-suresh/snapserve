import { CalendarCheck, History, Inbox } from 'lucide-react'
import { BookingGroupSection, ProJobCard } from '@/features/booking/booking-group'
import { useBookingControls } from '@/features/booking/use-booking-controls'

const GROUPS = [
  {
    group: 'REQUESTED',
    title: 'Requests',
    icon: Inbox,
    emptyTitle: 'No requests waiting',
    emptyBody: 'New booking requests land here for you to accept or decline.',
  },
  {
    group: 'UPCOMING',
    title: 'Upcoming jobs',
    icon: CalendarCheck,
    emptyTitle: 'No upcoming jobs',
    emptyBody: 'Requests you accept show here, soonest first.',
  },
  {
    group: 'PAST',
    title: 'Past',
    icon: History,
    emptyTitle: 'No past bookings yet',
    emptyBody: 'Finished, declined, cancelled and expired bookings are kept here.',
  },
] as const

/** Every booking a pro has, past ones included; the dashboard is for what needs doing now. */
export function ProBookingsPage() {
  const { controls, notice, dialog } = useBookingControls()

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Bookings</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        Requests, the jobs you’ve taken on and the ones behind you.
      </p>
      <div className="mt-8">
        {notice}
        {dialog}
        <div className="grid gap-10">
          {GROUPS.map(({ emptyBody, ...group }) => (
            <BookingGroupSection key={group.group} {...group} emptyBody={<p>{emptyBody}</p>}>
              {(booking, heading) => (
                <ProJobCard booking={booking} controls={controls} focusAfter={heading} />
              )}
            </BookingGroupSection>
          ))}
        </div>
      </div>
    </div>
  )
}
