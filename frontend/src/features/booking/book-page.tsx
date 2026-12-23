import { useParams } from 'react-router'
import { ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { useProvider } from '@/features/discovery/api'
import { ApiError } from '@/features/pro/api'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { BookSkeleton, CustomersOnly, NotListed, NotTakingBookings, Shell } from './book-states'
import { BookingFlow } from './booking-flow'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Booking a pro, for the customer whose pro can be booked; otherwise why not. */
export function BookPage() {
  const { proId = '' } = useParams()
  const account = useSignedInAccount()
  if (!UUID.test(proId)) return <NotListed />
  if (account.role !== 'CUSTOMER') return <CustomersOnly proId={proId} />
  // Keyed by account too: after a switch in another tab, nothing typed carries over.
  return <BookPro key={`${account.id} ${proId}`} proId={proId} />
}

function BookPro({ proId }: { proId: string }) {
  const pro = useProvider(proId)
  // Ahead of the data: a refetch that finds the pro gone leaves the old one in the cache. Any
  // other failure keeps the flow, and what has been typed into it.
  if (pro.error instanceof ApiError && pro.error.status === 404) return <NotListed />
  if (pro.data) {
    return pro.data.bookable ? <BookingFlow pro={pro.data} /> : <NotTakingBookings proId={proId} />
  }
  if (pro.isError) {
    return (
      <Shell title="Book a pro | SnapServe">
        <ErrorState
          titleAs="h1"
          title="The booking page couldn’t be loaded"
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void pro.refetch()} disabled={pro.isFetching}>
              {pro.isFetching ? 'Trying again…' : 'Try again'}
            </Button>
          }
        />
      </Shell>
    )
  }
  return <BookSkeleton />
}
