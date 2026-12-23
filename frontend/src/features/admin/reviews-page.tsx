import { MessageSquareText } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Status } from '@/components/ui/status'
import { Pagination } from '@/features/discovery/pagination'
import { Stars } from '@/features/discovery/stars'
import { ReviewRow } from '@/features/review/review-row'
import { type AdminReview, type ReviewVisibility, reviewHidden, useAdminReviews } from './api'
import { day } from './format'
import {
  ActionButton,
  type Confirmation,
  ConfirmDialog,
  ConsoleHeading,
  FilterLinks,
  ListState,
  useFilterHref,
  usePageNumber,
} from './parts'
import { PastTheEnd } from './pros-page'

const FILTERS: { label: string; value: ReviewVisibility; empty: string }[] = [
  { label: 'All', value: 'ALL', empty: 'No reviews yet' },
  { label: 'Visible', value: 'VISIBLE', empty: 'No visible reviews' },
  { label: 'Hidden', value: 'HIDDEN', empty: 'No hidden reviews' },
]

export function ReviewsPage() {
  const [params] = useSearchParams()
  const filter = FILTERS.find((item) => item.value === params.get('visibility')) ?? FILTERS[0]!
  const page = usePageNumber()
  const reviews = useAdminReviews(filter.value, page)
  const href = useFilterHref()
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)

  const askHide = (review: AdminReview) =>
    setConfirmation({
      title: `Hide ${review.customerName}’s review?`,
      description: <p>It leaves {review.proName}’s page and rating. You can unhide it.</p>,
      confirm: 'Hide review',
      sending: 'Hiding…',
      done: 'Review hidden.',
      run: () => reviewHidden(review.id, true),
    })

  return (
    <>
      <ConsoleHeading title="Reviews" />
      <div className="mt-6">
        <FilterLinks
          label="Which reviews"
          options={FILTERS.map((item) => ({
            label: item.label,
            to: href({ visibility: item.value === 'ALL' ? null : item.value }),
            active: item === filter,
          }))}
        />
      </div>
      <div className="mt-6">
        <ListState query={reviews} label="reviews">
          {(data) =>
            data.items.length === 0 ? (
              data.totalItems > 0 ? (
                <PastTheEnd to={href({})} />
              ) : (
                <EmptyState icon={MessageSquareText} title={filter.empty} />
              )
            ) : (
              <>
                <ul className="divide-y border-y">
                  {data.items.map((review) => (
                    <li key={review.id}>
                      <ModeratedReview review={review} onHide={() => askHide(review)} />
                    </li>
                  ))}
                </ul>
                <Pagination
                  page={page}
                  totalPages={data.totalPages}
                  href={(next) => href(next === 1 ? {} : { page: String(next) })}
                />
              </>
            )
          }
        </ListState>
      </div>
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  )
}

function ModeratedReview({ review, onHide }: { review: AdminReview; onHide: () => void }) {
  return (
    <ReviewRow
      who={
        <>
          <h2 className="break-words font-semibold leading-tight">
            {review.customerName} on {review.proName}
          </h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-sm">
            <Stars value={review.rating} />
            <span className="sr-only">Rated {review.rating} of 5</span>
            {day(review.createdAt)}
          </p>
          {review.hiddenAt ? (
            <p className="mt-2">
              <Status tone="danger">
                Hidden{review.hiddenByName ? ` by ${review.hiddenByName}` : ''} on{' '}
                {day(review.hiddenAt)}
              </Status>
            </p>
          ) : null}
        </>
      }
    >
      {review.comment ? (
        <p className="whitespace-pre-line break-words leading-relaxed">{review.comment}</p>
      ) : null}
      {review.reply ? (
        <div className="mt-3 border-l-2 pl-3 text-sm">
          <p className="font-semibold">Reply from {review.proName}</p>
          <p className="mt-0.5 whitespace-pre-line text-muted-foreground">{review.reply}</p>
        </div>
      ) : null}
      {review.hiddenAt ? (
        <ActionButton
          variant="link"
          className="h-11 px-0 text-muted-foreground"
          action={() => reviewHidden(review.id, false)}
          done="Review unhidden."
          label={`Unhide ${review.customerName}’s review of ${review.proName}`}
        >
          Unhide
        </ActionButton>
      ) : (
        <Button
          variant="link"
          className="h-11 px-0 text-muted-foreground"
          aria-label={`Hide ${review.customerName}’s review of ${review.proName}`}
          onClick={onHide}
        >
          Hide
        </Button>
      )}
    </ReviewRow>
  )
}
