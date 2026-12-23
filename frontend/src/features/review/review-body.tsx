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
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars value={review.rating} className="text-lg" />
        <span className="sr-only">Rated {review.rating} out of 5</span>
        <time dateTime={review.createdAt} className="text-muted-foreground text-sm">
          {shortDate(review.createdAt, timeZone)}
        </time>
      </p>
      {review.comment ? (
        <p className="mt-3 whitespace-pre-line break-words leading-relaxed">{review.comment}</p>
      ) : null}
      {review.hidden ? (
        <p className="mt-3 text-muted-foreground text-sm">
          Hidden by SnapServe. It isn’t public or counted.
        </p>
      ) : null}
      {review.reply ? (
        <div className="mt-4 border-primary/40 border-l-2 pl-4">
          <p className="font-semibold text-sm">{replyTitle}</p>
          <p className="mt-1 whitespace-pre-line break-words text-muted-foreground text-sm leading-relaxed">
            {review.reply.body}
          </p>
        </div>
      ) : null}
    </>
  )
}
