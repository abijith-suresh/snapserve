import { type Ref, useId } from 'react'
import { Label } from '@/components/ui/label'
import { REVIEW_TEXT_MAX } from './api'

/** A multi-line field with a character counter, for a review's comment and a pro's reply. */
export function TextField({
  label,
  value,
  onChange,
  error,
  readOnly,
  ref,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string
  readOnly?: boolean
  ref?: Ref<HTMLTextAreaElement>
}) {
  const id = useId()
  const counterId = `${id}-count`
  const errorId = `${id}-error`
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <textarea
        ref={ref}
        id={id}
        rows={4}
        maxLength={REVIEW_TEXT_MAX}
        value={value}
        readOnly={readOnly}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${errorId} ${counterId}` : counterId}
        className="mt-2 w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive sm:text-sm"
      />
      <p id={counterId} className="mt-1 text-right text-muted-foreground text-xs tabular-nums">
        {value.length} / {REVIEW_TEXT_MAX}
        <span className="sr-only"> characters used</span>
      </p>
      {error ? (
        <p id={errorId} role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </div>
  )
}
