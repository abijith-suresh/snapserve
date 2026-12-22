import { EyeOff } from 'lucide-react'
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
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
          <EyeOff aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          SnapServe has hidden this review. It isn’t on the public page or counted in the rating.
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
