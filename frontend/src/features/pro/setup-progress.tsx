import { cn } from '@/lib/utils'

/** Where the pro is in onboarding: a segment per step, filled as they go. */
export function SetupProgress({ steps, current }: { steps: number; current: number }) {
  return (
    <div>
      <p className="font-medium text-muted-foreground text-sm">
        Step {current + 1} of {steps}
      </p>
      <div
        aria-hidden="true"
        className="mt-2 grid gap-2"
        style={{ gridTemplateColumns: `repeat(${steps}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: steps }, (_, index) => (
          <span
            key={index}
            className={cn(
              'h-1.5 rounded-full bg-border transition-colors duration-300',
              index <= current && 'bg-primary'
            )}
          />
        ))}
      </div>
    </div>
  )
}
