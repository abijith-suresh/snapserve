import { Page, PageHeading } from '@/components/layout/page'
import { BookingTabs } from '@/features/booking/booking-group'

/** The customer's home: their bookings, with the ones behind them a tab away. */
export function CustomerBookingsPage() {
  return (
    <Page>
      <title>Your bookings | SnapServe</title>
      <PageHeading title="Your bookings" />
      <BookingTabs viewer="CUSTOMER" />
    </Page>
  )
}
