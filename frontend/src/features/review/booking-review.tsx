import { useEffect, useId, useRef, useState } from 'react'
import type { Booking, BookingViewer } from '@/features/booking/api'
import { firstName } from '@/features/discovery/format'
import { ReplyForm } from './reply-form'
import { ReviewBody } from './review-body'
import { ReviewForm } from './review-form'

/**
 * The review part of a completed booking: the form for a customer who hasn't reviewed it, else the
 * review and reply, with the reply form for its pro.
 */
export function BookingReviewSection({
  booking,
  viewer,
  onStale,
}: {
  booking: Booking
  viewer: BookingViewer
  onStale: (message: string) => void
}) {
  const headingId = useId()
  const heading = useRef<HTMLHeadingElement>(null)
  // The form and its button go once something is posted, so focus moves to what replaced them,
  // as soon as that is on screen.
  const [posted, setPosted] = useState(false)
  const { review } = booking
  useEffect(() => {
    if (posted && review && heading.current) {
      heading.current.focus()
      setPosted(false)
    }
  }, [posted, review])
  const onPosted = () => setPosted(true)
  const isPro = viewer === 'PROVIDER'

  if (booking.status !== 'COMPLETED') return null
  if (booking.canReview) {
    return <ReviewForm booking={booking} onPosted={onPosted} onStale={onStale} />
  }
  if (!review) {
    return isPro ? (
      <p className="rounded-2xl border border-dashed px-5 py-4 text-muted-foreground text-sm">
        {firstName(booking.customer.displayName)} hasn’t left a review yet. It will show here when
        they do.
      </p>
    ) : null
  }
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6"
    >
      <h2
        ref={heading}
        id={headingId}
        tabIndex={-1}
        className="rounded-sm font-semibold text-title outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {isPro ? `${firstName(booking.customer.displayName)}’s review` : 'Your review'}
      </h2>
      <ReviewBody
        review={review}
        timeZone={booking.timeZone}
        replyTitle={isPro ? 'Your reply' : `Reply from ${firstName(booking.pro.displayName)}`}
      />
      {booking.canReply ? (
        <div className="mt-5 border-t pt-5">
          <ReplyForm
            bookingId={booking.id}
            proId={booking.pro.id}
            customerName={booking.customer.displayName}
            onPosted={onPosted}
            onStale={onStale}
          />
        </div>
      ) : null}
    </section>
  )
}
