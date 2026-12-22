import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatRating, reviewCount } from './format'

/**
 * Five stars filled to the rating, to the nearest half. Decorative: callers put the number in
 * text next to it, so this is hidden from screen readers.
 */
export function Stars({ value, className }: { value: number; className?: string }) {
  const rounded = Math.round(value * 2) / 2
  return (
    <span aria-hidden="true" className={cn('inline-flex items-center gap-0.5', className)}>
      {[1, 2, 3, 4, 5].map((position) => {
        const fill = rounded >= position ? 1 : rounded >= position - 0.5 ? 0.5 : 0
        return (
          <span key={position} className="relative inline-block size-[1em]">
            <Star
              className="absolute inset-0 size-full text-border"
              fill="currentColor"
              strokeWidth={0}
            />
            {fill > 0 ? (
              <span
                className="absolute inset-0 overflow-hidden"
                style={{ width: fill === 1 ? '100%' : '50%' }}
              >
                <Star className="size-[1em] text-signal" fill="currentColor" strokeWidth={0} />
              </span>
            ) : null}
          </span>
        )
      })}
    </span>
  )
}

/**
 * The compact rating line used on cards: "★ 4.8 (12 reviews)", or a "New" marker for pros nobody
 * has reviewed yet, so a lack of reviews never reads as a bad score.
 */
export function RatingLine({
  average,
  count,
  className,
}: {
  average?: number | null
  count: number
  className?: string
}) {
  if (count === 0 || average === undefined || average === null) {
    return (
      <span className={cn('inline-flex items-center gap-1.5 text-muted-foreground', className)}>
        <span className="rounded-full bg-signal-soft px-2 py-0.5 font-semibold text-signal-foreground text-xs">
          New
        </span>
        No reviews yet
      </span>
    )
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5', className)}>
      <Star aria-hidden="true" className="size-4 text-signal" fill="currentColor" strokeWidth={0} />
      <span className="font-semibold tabular-nums">
        <span className="sr-only">Rated </span>
        {formatRating(average)}
        <span className="sr-only"> out of 5</span>
      </span>
      <span className="text-muted-foreground">({reviewCount(count)})</span>
    </span>
  )
}
