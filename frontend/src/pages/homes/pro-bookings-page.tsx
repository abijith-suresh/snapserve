import { Page } from '@/components/layout/page'
import { BookingTabs, ProOpenJobs } from '@/features/booking/booking-group'

/** Every booking a pro has, past ones included; the dashboard is for what needs doing now. */
export function ProBookingsPage() {
  return (
    <Page>
      <title>Bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Bookings</h1>
      <BookingTabs viewer="PROVIDER" open={<ProOpenJobs />} />
    </Page>
  )
}
