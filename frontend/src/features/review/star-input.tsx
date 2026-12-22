import { Star } from 'lucide-react'
import { type Ref, useId, useState } from 'react'
import { cn } from '@/lib/utils'

const WORDS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'] as const

/**
 * A rating from 1 to 5 as a group of native radio buttons drawn as stars, so arrow keys, touch and
 * screen readers work as they do for any radio group. 0 means none chosen yet.
 */
export function StarInput({
  legend,
  value,
  onChange,
  error,
  disabled,
  firstRef,
}: {
  legend: string
  value: number
  onChange: (rating: number) => void
  error?: string
  disabled?: boolean
  firstRef?: Ref<HTMLInputElement>
}) {
  const id = useId()
  const errorId = `${id}-error`
  // A preview for mouse users only; touch has no hover to leave again.
  const [hover, setHover] = useState(0)
  const shown = hover || value

  return (
    <fieldset disabled={disabled} aria-describedby={error ? errorId : undefined}>
      <legend className="font-semibold text-sm">{legend}</legend>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="-ml-1.5 flex" onPointerLeave={() => setHover(0)}>
          {WORDS.map((word, index) => {
            const rating = index + 1
            return (
              <label
                key={word}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setHover(rating)
                }}
                className="relative grid size-12 cursor-pointer place-items-center rounded-lg has-disabled:cursor-default has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
              >
                <input
                  ref={index === 0 ? firstRef : undefined}
                  type="radio"
                  name={id}
                  value={rating}
                  checked={value === rating}
                  onChange={() => onChange(rating)}
                  required
                  aria-describedby={error ? errorId : undefined}
                  className="sr-only"
                />
                <Star
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className={cn(
                    'size-9 transition-colors motion-reduce:transition-none',
                    rating <= shown ? 'fill-signal text-signal' : 'text-muted-foreground'
                  )}
                />
                <span className="sr-only">
                  {rating} {rating === 1 ? 'star' : 'stars'}, {word.toLowerCase()}
                </span>
              </label>
            )
          })}
        </div>
        <span aria-hidden="true" className="font-semibold text-muted-foreground text-sm">
          {shown ? WORDS[shown - 1] : 'Tap a star'}
        </span>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}
