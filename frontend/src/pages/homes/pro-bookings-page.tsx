import { BookingTabs, ProOpenJobs } from '@/features/booking/booking-group'

/** Every booking a pro has, past ones included; the dashboard is for what needs doing now. */
export function ProBookingsPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Bookings</h1>
      <BookingTabs viewer="PROVIDER" open={<ProOpenJobs />} />
    </div>
  )
}
