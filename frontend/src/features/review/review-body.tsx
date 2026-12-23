import { shortDate } from '@/features/discovery/format'
import { Stars } from '@/features/discovery/stars'
import type { BookingReview } from './api'

/** What a review says, and the reply under it, for the two people on the booking. */
export function ReviewBody({
  review,
  timeZone,
  replyTitle,
}: {
  review: BookingReview
  timeZone: string
  /** "Your reply", or "Reply from Ravi". */
  replyTitle: string
}) {
  return (
    <>
      <ReviewRating review={review} timeZone={timeZone} />
      <div className="mt-3">
        <ReviewWords review={review} replyTitle={replyTitle} />
      </div>
    </>
  )
}

/** A review's stars and the day it was written. */
export function ReviewRating({ review, timeZone }: { review: BookingReview; timeZone: string }) {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Stars value={review.rating} className="text-lg" />
      <span className="sr-only">Rated {review.rating} out of 5</span>
      <time dateTime={review.createdAt} className="text-muted-foreground text-sm">
        {shortDate(review.createdAt, timeZone)}
      </time>
    </p>
  )
}

/** The comment, whether it is hidden, and the reply under it. */
export function ReviewWords({ review, replyTitle }: { review: BookingReview; replyTitle: string }) {
  return (
    <div className="grid gap-3 empty:hidden">
      {review.comment ? (
        <p className="whitespace-pre-line break-words leading-relaxed">{review.comment}</p>
      ) : null}
      {review.hidden ? (
        <p className="text-muted-foreground text-sm">
          Hidden by SnapServe. It isn’t public or counted.
        </p>
      ) : null}
      {review.reply ? (
        <div className="border-primary/40 border-l-2 pl-4">
          <p className="font-semibold text-sm">{replyTitle}</p>
          <p className="mt-1 whitespace-pre-line break-words text-muted-foreground text-sm leading-relaxed">
            {review.reply.body}
          </p>
        </div>
      ) : null}
    </div>
  )
}
