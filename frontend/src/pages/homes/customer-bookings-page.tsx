import { BookingTabs, CustomerOpenBookings } from '@/features/booking/booking-group'

/** The customer's home: their bookings, with the ones behind them a tab away. */
export function CustomerBookingsPage() {
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Your bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Your bookings</h1>
      <BookingTabs viewer="CUSTOMER" open={<CustomerOpenBookings />} />
    </div>
  )
}
