import { CalendarClock, Check, Droplets, MapPin } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

type Stage = 'requested' | 'confirmed'

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * The landing page's one illustrated moment: an example booking request,
 * drawn as a tear-off job slip, that flips from "Requested" to "Confirmed"
 * shortly after load. It shows the real flow: you request, the pro confirms.
 */
export function RequestTicket({ className }: { className?: string }) {
  const [stage, setStage] = useState<Stage>(() =>
    prefersReducedMotion() ? 'confirmed' : 'requested'
  )

  useEffect(() => {
    if (stage === 'confirmed') return
    const timer = window.setTimeout(() => setStage('confirmed'), 1800)
    return () => window.clearTimeout(timer)
  }, [stage])

  const confirmed = stage === 'confirmed'

  return (
    <figure className={cn('relative', className)}>
      <div className="relative -rotate-[1.5deg] rounded-2xl border bg-card shadow-lg">
        <div className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl bg-accent text-accent-foreground">
                <Droplets aria-hidden="true" className="size-5" />
              </span>
              <div>
                <p className="text-muted-foreground text-sm">Plumbing</p>
                <p className="font-semibold text-lg leading-tight">Fix a leaking kitchen tap</p>
              </div>
            </div>
            <Badge
              variant={confirmed ? 'success' : 'signal'}
              className="mt-1 transition-colors duration-500"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 rounded-full',
                  confirmed ? 'bg-success' : 'animate-pulse bg-signal'
                )}
              />
              {confirmed ? 'Confirmed' : 'Requested'}
            </Badge>
          </div>

          <dl className="mt-6 grid gap-3 text-sm">
            <div className="flex items-center gap-3">
              <dt className="sr-only">When</dt>
              <CalendarClock aria-hidden="true" className="size-4 text-muted-foreground" />
              <dd>Saturday, 10:00 am, about an hour</dd>
            </div>
            <div className="flex items-center gap-3">
              <dt className="sr-only">Where</dt>
              <MapPin aria-hidden="true" className="size-4 text-muted-foreground" />
              <dd>Your address, kept on the booking</dd>
            </div>
          </dl>
        </div>

        {/* Perforation: a dashed rule with a notch cut from each side. */}
        <div aria-hidden="true" className="relative h-0 border-t-2 border-dashed">
          <span className="absolute -top-3 -left-3 size-6 rounded-full border-r bg-background" />
          <span className="absolute -top-3 -right-3 size-6 rounded-full border-l bg-background" />
        </div>

        <ol className="grid gap-3.5 p-6 text-sm sm:p-7">
          <Step done label="You pick a time and send the request" />
          <Step
            done={confirmed}
            active={!confirmed}
            label={confirmed ? 'The pro accepted' : 'Waiting for the pro to accept'}
          />
          <Step label="After the job, you leave a review" />
        </ol>
      </div>
      <figcaption className="mt-6 text-center text-muted-foreground text-sm">
        An example request. Nothing is booked until the pro accepts.
      </figcaption>
    </figure>
  )
}

function Step({ label, done, active }: { label: string; done?: boolean; active?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors duration-500',
          done && 'border-primary bg-primary text-primary-foreground',
          active && 'border-signal bg-signal-soft',
          !done && !active && 'border-border'
        )}
      >
        {done ? <Check className="size-3.5" strokeWidth={3} /> : null}
      </span>
      <span className={cn(!done && !active && 'text-muted-foreground')}>{label}</span>
    </li>
  )
}
