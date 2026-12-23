import { Page, PageHeading } from '@/components/layout/page'
import { BookingTabs } from '@/features/booking/booking-group'

/** Every booking a pro has, past ones included; the dashboard is for what needs doing now. */
export function ProBookingsPage() {
  return (
    <Page>
      <title>Bookings | SnapServe</title>
      <PageHeading title="Bookings" />
      <BookingTabs viewer="PROVIDER" />
    </Page>
  )
}
