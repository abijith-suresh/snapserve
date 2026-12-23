import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { type PublicProvider, useProviderReviews } from './api'
import { firstName, shortDate } from './format'
import { Stars } from './stars'

/** What customers wrote, newest first. The average and count are under the pro's name. */
export function ReviewsSection({ pro }: { pro: PublicProvider }) {
  const ids = useId()
  const hasReviews = pro.rating.count > 0
  const reviews = useProviderReviews(pro.id, hasReviews)
  const items = reviews.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <section aria-labelledby={`${ids}-heading`}>
      <h2 id={`${ids}-heading`} className="font-bold text-title">
        Reviews
      </h2>

      {!hasReviews ? (
        <p className="mt-3 text-muted-foreground">No reviews yet</p>
      ) : reviews.isPending ? (
        <div role="status" className="mt-4 grid gap-6">
          <span className="sr-only">Loading reviews</span>
          {['a', 'b'].map((key) => (
            <div key={key}>
              <Skeleton className="h-4 w-32" />
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-3/4" />
            </div>
          ))}
        </div>
      ) : reviews.isError && !reviews.data ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <p>Reviews couldn’t be loaded.</p>
          <Button variant="outline" onClick={() => void reviews.refetch()}>
            Try again
          </Button>
        </div>
      ) : (
        <>
          <ol className="mt-4 divide-y border-y">
            {items.map((review) => (
              <li key={review.id}>
                <article className="py-4">
                  <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="font-semibold">{review.authorName}</p>
                    <p className="flex items-center text-sm">
                      <Stars value={review.rating} />
                      <span className="sr-only">Rated {review.rating} out of 5</span>
                    </p>
                    <time
                      dateTime={review.createdAt}
                      className="ml-auto text-muted-foreground text-sm"
                    >
                      {shortDate(review.createdAt, pro.timeZone)}
                    </time>
                  </header>
                  {review.comment ? (
                    <p className="mt-2 whitespace-pre-line break-words leading-relaxed">
                      {review.comment}
                    </p>
                  ) : null}
                  {review.reply ? (
                    <div className="mt-3 border-l-2 pl-4">
                      <p className="font-semibold text-sm">
                        Reply from {firstName(pro.displayName)}
                      </p>
                      <p className="mt-1 whitespace-pre-line break-words text-muted-foreground text-sm leading-relaxed">
                        {review.reply.body}
                      </p>
                    </div>
                  ) : null}
                </article>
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
    </section>
  )
}
