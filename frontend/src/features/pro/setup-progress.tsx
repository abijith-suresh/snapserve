import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SetupProgressProps {
  steps: string[]
  /** Zero-based index of the step being worked on. */
  current: number
}

/**
 * Where the pro is in onboarding: a segment per step, filled as steps are done. Phones show only
 * the current step's name; wider screens name every step.
 */
export function SetupProgress({ steps, current }: SetupProgressProps) {
  return (
    <nav aria-label="Set-up progress">
      <p className="font-medium text-muted-foreground text-sm sm:hidden">
        Step {current + 1} of {steps.length}:{' '}
        <span className="text-foreground">{steps[current]}</span>
      </p>
      <ol
        className="mt-2 grid gap-2 sm:mt-0 sm:gap-3"
        style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
      >
        {steps.map((step, index) => {
          const done = index < current
          const active = index === current
          return (
            <li key={step} aria-current={active ? 'step' : undefined} className="min-w-0">
              <span
                aria-hidden="true"
                className={cn(
                  'block h-1.5 rounded-full bg-border transition-colors duration-300',
                  (done || active) && 'bg-primary'
                )}
              />
              <span
                className={cn(
                  'mt-2.5 hidden items-center gap-1.5 text-sm sm:flex',
                  active ? 'font-semibold' : 'text-muted-foreground'
                )}
              >
                {done ? (
                  <Check
                    aria-hidden="true"
                    className="size-4 shrink-0 text-primary"
                    strokeWidth={2.5}
                  />
                ) : (
                  <span aria-hidden="true" className="tabular-nums">
                    {index + 1}.
                  </span>
                )}
                <span className="truncate">{step}</span>
                <span className="sr-only">{done ? ' (done)' : active ? ' (current)' : ''}</span>
              </span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
