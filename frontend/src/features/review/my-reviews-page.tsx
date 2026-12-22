import { ArrowLeft, MessageSquareQuote, Reply } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { shortDate } from '@/features/discovery/format'
import { cn } from '@/lib/utils'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { type MyReview, useMyReviews } from './api'
import { ReplyForm } from './reply-form'
import { ReviewBody } from './review-body'

/** Every review a pro has received, with those still waiting for a reply on top. */
export function MyReviewsPage() {
  const query = useMyReviews()
  const waiting = useMyReviews({ needsReply: true }).data?.pages[0]?.totalItems
  const items = query.data?.pages.flatMap((page) => page.items) ?? []

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Your reviews | SnapServe</title>
      <Button asChild variant="link" className="h-auto px-0 has-[>svg]:px-0">
        <Link to="/pro/dashboard">
          <ArrowLeft aria-hidden="true" />
          Dashboard
        </Link>
      </Button>
      <h1 className="mt-4 font-bold text-headline">Your reviews</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        {waiting === undefined
          ? 'What customers said about your jobs.'
          : waiting === 0
            ? 'You’re all caught up: nothing is waiting for a reply.'
            : `${waiting} ${waiting === 1 ? 'review is' : 'reviews are'} waiting for your reply.`}
      </p>

      <div className="mt-8">
        {query.isPending ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">Loading your reviews</span>
            <Skeleton className="h-40 rounded-2xl" />
            <Skeleton className="h-40 rounded-2xl" />
          </div>
        ) : query.isError && !query.data ? (
          <ErrorState
            titleAs="h2"
            title="Your reviews couldn’t be loaded"
            description={<p>Check your connection and try again.</p>}
            actions={
              <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
                Try again
              </Button>
            }
          />
        ) : items.length === 0 ? (
          <EmptyState
            titleAs="h2"
            icon={MessageSquareQuote}
            title="No reviews yet"
            description={
              <p>Once you mark a job completed, the customer can rate it. Reviews show up here.</p>
            }
          />
        ) : (
          <>
            <ul className="grid gap-4">
              {items.map((item) => (
                <li key={item.bookingId}>
                  <ReceivedReview item={item} />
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

function ReceivedReview({ item }: { item: MyReview }) {
  const { review } = item
  // The pro's own id: their public page is what a reply changes.
  const proId = useSignedInAccount().id
  const [replying, setReplying] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const needsReply = !review.hidden && !review.reply
  const titleId = `review-${item.bookingId}`

  // The form leaves with whatever the person did, so focus goes back to something that stays.
  function close(focus: () => void) {
    setReplying(false)
    requestAnimationFrame(focus)
  }

  return (
    <article
      aria-labelledby={titleId}
      className={cn('rounded-2xl border bg-card p-5', needsReply && 'border-signal shadow-xs')}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            ref={heading}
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
        {needsReply ? <Badge variant="signal">Needs a reply</Badge> : null}
      </div>
      <ReviewBody review={review} timeZone={item.timeZone} replyTitle="Your reply" />
      {replying && needsReply ? (
        <div className="mt-5 border-t pt-5">
          <ReplyForm
            bookingId={item.bookingId}
            proId={proId}
            customerName={item.customerName}
            autoFocus
            onPosted={() => close(() => heading.current?.focus())}
            onStale={(message) => {
              toast.error(message)
              close(() => heading.current?.focus())
            }}
            onCancel={() => close(() => opener.current?.focus())}
          />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        {needsReply && !replying ? (
          <Button ref={opener} onClick={() => setReplying(true)} aria-describedby={titleId}>
            <Reply aria-hidden="true" />
            Reply
          </Button>
        ) : null}
        <Button asChild variant="link" className="ml-auto">
          <Link to={`/pro/bookings/${item.bookingId}`} aria-describedby={titleId}>
            View booking
          </Link>
        </Button>
      </div>
    </article>
  )
}
