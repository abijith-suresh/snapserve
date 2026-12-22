import { EyeOff, MessageSquareText } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Pagination } from '@/features/discovery/pagination'
import { Stars } from '@/features/discovery/stars'
import { cn } from '@/lib/utils'
import { type AdminReview, type ReviewVisibility, reviewHidden, useAdminReviews } from './api'
import { day } from './format'
import {
  ActionButton,
  type Confirmation,
  ConfirmDialog,
  FilterLinks,
  ListState,
  PageHeading,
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
      description: (
        <p>
          It disappears from {review.proName}’s page and stops counting towards their rating. It
          isn’t deleted: you can unhide it.
        </p>
      ),
      confirm: 'Hide review',
      sending: 'Hiding…',
      done: 'Review hidden.',
      run: () => reviewHidden(review.id, true),
    })

  return (
    <>
      <PageHeading title="Reviews" lead="Hide the abusive ones. Ratings follow at once." />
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
                <EmptyState
                  icon={MessageSquareText}
                  title={filter.empty}
                  description={<p>Customers review a job once it’s completed.</p>}
                />
              )
            ) : (
              <>
                <ul className="grid gap-4">
                  {data.items.map((review) => (
                    <li key={review.id}>
                      <ReviewRow review={review} onHide={() => askHide(review)} />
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

function ReviewRow({ review, onHide }: { review: AdminReview; onHide: () => void }) {
  const hidden = Boolean(review.hiddenAt)
  return (
    <article className={cn('rounded-xl border bg-card p-5 shadow-xs', hidden && 'border-dashed')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold leading-tight">
            {review.customerName} on {review.proName}
          </h2>
          <p className="mt-1.5 flex items-center gap-2 text-muted-foreground text-sm">
            <Stars value={review.rating} />
            <span>
              <span className="sr-only">Rated </span>
              {review.rating} of 5, {day(review.createdAt)}
            </span>
          </p>
        </div>
        {hidden ? (
          <ActionButton
            variant="outline"
            action={() => reviewHidden(review.id, false)}
            done="Review unhidden."
            label={`Unhide ${review.customerName}’s review of ${review.proName}`}
          >
            Unhide
          </ActionButton>
        ) : (
          <Button
            variant="outline"
            aria-label={`Hide ${review.customerName}’s review of ${review.proName}`}
            onClick={onHide}
          >
            <EyeOff aria-hidden="true" />
            Hide
          </Button>
        )}
      </div>
      {review.comment ? (
        <p className="mt-3 max-w-3xl whitespace-pre-line leading-relaxed">{review.comment}</p>
      ) : (
        <p className="mt-3 text-muted-foreground text-sm">No comment.</p>
      )}
      {review.reply ? (
        <div className="mt-3 max-w-3xl border-l-2 pl-3 text-sm">
          <p className="font-semibold">Reply from {review.proName}</p>
          <p className="mt-0.5 whitespace-pre-line text-muted-foreground">{review.reply}</p>
        </div>
      ) : null}
      {review.hiddenAt ? (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-muted-foreground text-sm">
          <Badge variant="secondary">Hidden</Badge>
          {review.hiddenByName ? `by ${review.hiddenByName} on ` : 'on '}
          {day(review.hiddenAt)}
        </p>
      ) : null}
    </article>
  )
}
