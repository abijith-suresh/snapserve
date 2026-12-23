import { Check, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { Step } from './booking-copy'
import { shortDay } from './format'

const SPOKEN: Record<Step['state'], string> = {
  done: 'done',
  current: 'current step',
  next: 'not yet',
  ended: 'ended here',
}

/**
 * How far a booking has got and when, ending where it really ended. `review` takes the last step's
 * place once there is a review to write or read; it brings its own heading.
 */
export function BookingProgress({
  steps,
  timeZone,
  review,
}: {
  steps: Step[]
  timeZone: string
  review?: ReactNode
}) {
  return (
    <ol aria-label="Progress">
      {steps.map((step, index) => (
        <li
          key={step.key}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0"
        >
          {index < steps.length - 1 ? (
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-6 bottom-0 left-[0.6875rem] w-0.5',
                step.state === 'done' ? 'bg-primary/40' : 'bg-border'
              )}
            />
          ) : null}
          <Marker state={step.state} />
          <div className="min-w-0">
            {step.key === 'review' && review ? (
              review
            ) : (
              <p className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
                <span
                  className={cn(
                    'break-words',
                    step.state === 'next' ? 'text-muted-foreground' : 'font-semibold'
                  )}
                >
                  {step.label}
                  <span className="sr-only">, {SPOKEN[step.state]}</span>
                </span>
                {step.at ? (
                  <time dateTime={step.at} className="text-muted-foreground text-sm">
                    {shortDay(step.at, timeZone)}
                  </time>
                ) : step.waiting ? (
                  <span className="text-muted-foreground text-sm">{step.waiting}</span>
                ) : null}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

function Marker({ state }: { state: Step['state'] }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-6 items-center justify-center rounded-full',
        state === 'done' && 'bg-primary text-primary-foreground',
        state === 'ended' && 'bg-muted-foreground text-background',
        state === 'current' && 'border-2 border-primary bg-card',
        state === 'next' && 'border-2 border-input bg-card'
      )}
    >
      {state === 'done' ? <Check className="size-4" strokeWidth={3} /> : null}
      {state === 'ended' ? <X className="size-4" strokeWidth={3} /> : null}
      {state === 'current' ? <span className="size-2.5 rounded-full bg-primary" /> : null}
    </span>
  )
}
