import { MessageSquareQuote } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { shortDate } from '@/features/discovery/format'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { type MyReview, useMyReviews } from './api'
import { ReplyForm } from './reply-form'
import { ReviewBody } from './review-body'

/** Every review a pro has received, with those still waiting for a reply on top. */
export function MyReviewsPage() {
  const query = useMyReviews()
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const title = useRef<HTMLHeadingElement>(null)

  // A reply takes its form away, and the refetch after it moves the row down the list, perhaps
  // past the pages loaded. Until that lands, focus that gets dropped goes back to the row, or to
  // the page's heading once the row is gone.
  const [answered, setAnswered] = useState<string>()
  useEffect(() => {
    // Also run when a new list arrives.
    void query.dataUpdatedAt
    if (!answered) return
    if (!document.activeElement || document.activeElement === document.body) {
      const card = document.getElementById(cardTitleId(answered))
      ;(card ?? title.current)?.focus()
    }
    if (!query.isFetching) setAnswered(undefined)
  }, [answered, query.dataUpdatedAt, query.isFetching])

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Your reviews | SnapServe</title>
      <h1
        ref={title}
        tabIndex={-1}
        className="rounded-sm font-bold text-headline outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        Your reviews
      </h1>
      <div className="mt-8">
        {query.isPending ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">Loading your reviews</span>
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        ) : query.isError && !query.data ? (
          <ErrorState
            titleAs="h2"
            title="Your reviews couldn’t be loaded"
            actions={
              <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
                Try again
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState titleAs="h2" icon={MessageSquareQuote} title="No reviews yet" />
        ) : (
          <>
            <ul className="divide-y border-y">
              {items.map((item) => (
                <li key={item.bookingId}>
                  <ReceivedReview item={item} onAnswered={() => setAnswered(item.bookingId)} />
                </li>
              ))}
            </ul>
            {query.hasNextPage ? (
              <Button
                variant="outline"
                className="mt-5 w-full sm:w-auto"
                onClick={() => void query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
              >
                {query.isFetchingNextPage ? 'Loading…' : 'Show more reviews'}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

const cardTitleId = (bookingId: string) => `review-${bookingId}`

function ReceivedReview({ item, onAnswered }: { item: MyReview; onAnswered: () => void }) {
  const { review } = item
  // The pro's own id: their public page is what a reply changes.
  const proId = useSignedInAccount().id
  const [replying, setReplying] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const needsReply = !review.hidden && !review.reply
  const titleId = cardTitleId(item.bookingId)

  // The reply is posted, here or elsewhere: the page sees to focus.
  function done() {
    setReplying(false)
    onAnswered()
  }

  return (
    <article aria-labelledby={titleId} className="py-5">
      <div className="min-w-0">
        <h2
          id={titleId}
          tabIndex={-1}
          className="break-words rounded-sm font-semibold text-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {item.customerName}
        </h2>
        <p className="break-words text-muted-foreground text-sm">
          {item.serviceTitle} on {shortDate(item.scheduledStart, item.timeZone)}
        </p>
      </div>
      <ReviewBody review={review} timeZone={item.timeZone} replyTitle="Your reply" />
      {replying && needsReply ? (
        <div className="mt-5 border-t pt-5">
          <ReplyForm
            bookingId={item.bookingId}
            proId={proId}
            customerName={item.customerName}
            autoFocus
            onPosted={done}
            onStale={(message) => {
              toast.error(message)
              done()
            }}
            onCancel={() => {
              setReplying(false)
              requestAnimationFrame(() => opener.current?.focus())
            }}
          />
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2">
        {needsReply && !replying ? (
          <Button
            ref={opener}
            variant="outline"
            className="h-11"
            onClick={() => setReplying(true)}
            aria-describedby={titleId}
          >
            Reply
          </Button>
        ) : null}
        <Button asChild variant="link" className="h-11 px-0">
          <Link to={`/pro/bookings/${item.bookingId}`} aria-describedby={titleId}>
            View booking
          </Link>
        </Button>
      </div>
    </article>
  )
}
