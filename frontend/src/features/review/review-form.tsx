import { Loader2 } from 'lucide-react'
import { type FormEvent, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { TextAreaField } from '@/features/auth/form-fields'
import { type Booking, isStale } from '@/features/booking/api'
import { firstName } from '@/features/discovery/format'
import { REVIEW_TEXT_MAX, useReviewBooking } from './api'
import { formError } from './errors'
import { StarInput } from './star-input'

/** The customer's one chance to say how a completed job went. */
export function ReviewForm({
  booking,
  onPosted,
  onStale,
}: {
  booking: Booking
  onPosted: () => void
  /** The review was refused because the booking had moved on, say a review from another tab. */
  onStale: (message: string) => void
}) {
  const post = useReviewBooking(booking.id, booking.pro.id)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [ratingError, setRatingError] = useState('')
  const [error, setError] = useState('')
  const firstStar = useRef<HTMLInputElement>(null)
  const headingId = useId()
  const name = firstName(booking.pro.displayName)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (post.isPending) return
    setError('')
    if (rating === 0) {
      setRatingError('Choose a star rating')
      firstStar.current?.focus()
      return
    }
    try {
      await post.mutateAsync({ rating, comment })
      toast.success(`Thanks. Your review of ${name} is posted.`)
      onPosted()
    } catch (failure) {
      if (isStale(failure)) onStale(formError(failure))
      else setError(formError(failure))
    }
  }

  return (
    <section aria-labelledby={headingId} className="border-t pt-6">
      <h2 id={headingId} className="font-bold text-title">
        How did {name} do?
      </h2>
      <p className="mt-1 max-w-prose text-muted-foreground text-sm">
        It’s public, with your first name and initial. You can’t change it later.
      </p>
      <form noValidate onSubmit={(event) => void submit(event)} className="mt-5 grid gap-5">
        <StarInput
          legend="Your rating"
          value={rating}
          onChange={(next) => {
            setRating(next)
            setRatingError('')
          }}
          error={ratingError}
          disabled={post.isPending}
          firstRef={firstStar}
        />
        <TextAreaField
          id={`${headingId}-comment`}
          label="About the job (optional)"
          rows={4}
          maxLength={REVIEW_TEXT_MAX}
          counter={{ length: comment.length, max: REVIEW_TEXT_MAX }}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          readOnly={post.isPending}
        />
        {error ? (
          <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="sm:justify-self-start" disabled={post.isPending}>
          {post.isPending ? (
            <>
              <Loader2 aria-hidden="true" className="animate-spin" />
              Posting…
            </>
          ) : (
            'Post review'
          )}
        </Button>
      </form>
    </section>
  )
}
