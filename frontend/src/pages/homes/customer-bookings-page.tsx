import { CalendarPlus } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { useSignedInAccount } from './use-signed-in-account'

/** The customer's home. Booking history arrives with the booking slice. */
export function CustomerBookingsPage() {
  const account = useSignedInAccount()

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-16">
      <title>Your bookings | SnapServe</title>
      <h1 className="font-bold text-headline">Your bookings</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        Hi {account.displayName}. Requests you send, and the pro’s answer, will show up here.
      </p>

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
    </div>
  )
}
