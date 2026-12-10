import { Check } from 'lucide-react'
import type { ReactNode, Ref } from 'react'
import { cn } from '@/lib/utils'

interface StepProps {
  id: string
  number: number
  title: string
  /** Shown under the title, such as the choice made so far. */
  description?: ReactNode
  done?: boolean
  children: ReactNode
  headingRef?: Ref<HTMLHeadingElement>
  className?: string
}

/**
 * One numbered step of the booking flow. The heading can take focus, so the flow can send a
 * keyboard or screen-reader user back to a step that needs attention.
 */
export function Step({
  id,
  number,
  title,
  description,
  done = false,
  children,
  headingRef,
  className,
}: StepProps) {
  return (
    <section aria-labelledby={`${id}-heading`} className={cn('relative min-w-0', className)}>
      <div className="flex items-start gap-3.5">
        <span
          aria-hidden="true"
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-full font-bold text-sm tabular-nums transition-colors',
            done
              ? 'bg-primary text-primary-foreground'
              : 'border-2 border-primary/40 bg-card text-primary'
          )}
        >
          {done ? <Check className="size-4" strokeWidth={3} /> : number}
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2
            id={`${id}-heading`}
            ref={headingRef}
            tabIndex={-1}
            className="rounded-sm font-bold text-xl leading-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className="sr-only">Step {number}: </span>
            {title}
          </h2>
          {description ? (
            <div className="mt-1 text-muted-foreground text-sm">{description}</div>
          ) : null}
        </div>
      </div>
      <div className="mt-4 min-w-0 sm:pl-[2.875rem]">{children}</div>
    </section>
  )
}
