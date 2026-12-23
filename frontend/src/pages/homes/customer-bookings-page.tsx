import { Page } from '@/components/layout/page'
import { BookingTabs, CustomerOpenBookings } from '@/features/booking/booking-group'

/** The customer's home: their bookings, with the ones behind them a tab away. */
export function CustomerBookingsPage() {
  return (
    <Page>
      <title>Your bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Your bookings</h1>
      <BookingTabs viewer="CUSTOMER" open={<CustomerOpenBookings />} />
    </Page>
  )
}
