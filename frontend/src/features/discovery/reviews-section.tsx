import { MessageSquareQuote, Star } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { type PublicProvider, useProviderReviews } from './api'
import { firstName, formatRating, reviewCount, shortDate } from './format'
import { Stars } from './stars'

/** The rating summary, the spread of stars, and the reviews themselves, newest first. */
export function ReviewsSection({ pro }: { pro: PublicProvider }) {
  const ids = useId()
  const { rating } = pro
  const hasReviews = rating.count > 0
  const reviews = useProviderReviews(pro.id, hasReviews)
  const items = reviews.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <section aria-labelledby={`${ids}-heading`}>
      <h2 id={`${ids}-heading`} className="font-bold text-title">
        Reviews
      </h2>

      {!hasReviews ? (
        <div className="mt-5 flex flex-col items-start gap-4 rounded-2xl border border-dashed bg-card/60 p-6 sm:flex-row sm:items-center">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-signal-soft text-signal-foreground">
            <MessageSquareQuote aria-hidden="true" className="size-6" strokeWidth={1.75} />
          </span>
          <div>
            <p className="font-semibold">No reviews yet</p>
            <p className="mt-1 text-muted-foreground text-sm leading-relaxed">
              {firstName(pro.displayName)} is new here. Reviews appear once customers finish a job
              and rate it, and only customers who booked can leave one.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-6 rounded-2xl border bg-card p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-10 sm:p-6">
            <div>
              <p className="font-bold text-5xl tabular-nums tracking-tight">
                {formatRating(rating.average ?? 0)}
                <span className="sr-only"> out of 5</span>
              </p>
              <Stars value={rating.average ?? 0} className="mt-2 text-xl" />
              <p className="mt-1 text-muted-foreground text-sm">{reviewCount(rating.count)}</p>
            </div>
            <ul aria-label="Reviews by star rating" className="grid content-center gap-2">
              {rating.distribution.map((row) => {
                const share = rating.count === 0 ? 0 : row.count / rating.count
                return (
                  <li key={row.stars} className="flex items-center gap-3 text-sm">
                    <span className="flex w-8 shrink-0 items-center gap-1 tabular-nums">
                      {row.stars}
                      <Star
                        aria-hidden="true"
                        className="size-3.5 text-signal"
                        fill="currentColor"
                        strokeWidth={0}
                      />
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full bg-signal"
                        style={{ width: `${Math.round(share * 100)}%` }}
                      />
                    </span>
                    <span className="w-8 shrink-0 text-right text-muted-foreground tabular-nums">
                      {row.count}
                    </span>
                    <span className="sr-only">
                      {row.stars} {row.stars === 1 ? 'star' : 'stars'}: {reviewCount(row.count)}
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>

          {reviews.isPending ? (
            <div role="status" className="mt-6 grid gap-4">
              <span className="sr-only">Loading reviews</span>
              {['a', 'b'].map((key) => (
                <div key={key} className="rounded-2xl border p-5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="mt-4 h-4 w-full" />
                  <Skeleton className="mt-2 h-4 w-3/4" />
                </div>
              ))}
            </div>
          ) : reviews.isError ? (
            <div role="alert" className="mt-6 rounded-2xl bg-destructive-soft/60 p-5 text-sm">
              <p className="font-semibold">Reviews couldn’t be loaded.</p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => void reviews.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            <>
              <ol className="mt-6 grid grid-cols-1 gap-4">
                {items.map((review) => (
                  <li key={review.id}>
                    {!review.comment && !review.reply ? (
                      // A rating with nothing written: one quiet line, not an empty card.
                      <article className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-dashed px-5 py-3 text-sm">
                        <p className="font-semibold">{review.authorName}</p>
                        <p className="flex items-center">
                          <Stars value={review.rating} />
                          <span className="sr-only">Rated {review.rating} out of 5</span>
                        </p>
                        <time dateTime={review.createdAt} className="ml-auto text-muted-foreground">
                          {shortDate(review.createdAt, pro.timeZone)}
                        </time>
                      </article>
                    ) : (
                      <article className="rounded-2xl border bg-card p-5">
                        <header className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold">{review.authorName}</p>
                          <time
                            dateTime={review.createdAt}
                            className="text-muted-foreground text-sm"
                          >
                            {shortDate(review.createdAt, pro.timeZone)}
                          </time>
                        </header>
                        <p className="mt-1 flex items-center gap-2 text-sm">
                          <Stars value={review.rating} />
                          <span className="sr-only">Rated {review.rating} out of 5</span>
                        </p>
                        {review.comment ? (
                          <p className="mt-3 whitespace-pre-line break-words leading-relaxed">
                            {review.comment}
                          </p>
                        ) : null}
                        {review.reply ? (
                          <div className="mt-4 border-primary/40 border-l-2 pl-4">
                            <p className="font-semibold text-sm">
                              Reply from {firstName(pro.displayName)}
                            </p>
                            <p className="mt-1 whitespace-pre-line break-words text-muted-foreground text-sm leading-relaxed">
                              {review.reply.body}
                            </p>
                          </div>
                        ) : null}
                      </article>
                    )}
                  </li>
                ))}
              </ol>
              {reviews.hasNextPage ? (
                <Button
                  variant="outline"
                  className="mt-5 w-full sm:w-auto"
                  onClick={() => void reviews.fetchNextPage()}
                  disabled={reviews.isFetchingNextPage}
                >
                  {reviews.isFetchingNextPage ? 'Loading…' : 'Show more reviews'}
                </Button>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  )
}
