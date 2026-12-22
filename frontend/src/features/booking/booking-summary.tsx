import { CalendarClock, Clock, Info, Loader2, MapPin, Send } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Perforation } from '@/components/ui/perforation'
import { UserAvatar } from '@/components/user-avatar'
import type { PublicOffering, PublicProvider } from '@/features/discovery/api'
import { firstName, zoneName } from '@/features/discovery/format'
import { formatDuration } from '@/features/pro/format'
import { bookingDay, timeRange } from './format'
import type { Quote } from './quote'

interface BookingSummaryProps {
  pro: PublicProvider
  offering: PublicOffering | null
  minutes: number | null
  quote: Quote | null
  start: string | null
  city: string
  formId: string
  submitting: boolean
  /** The chosen time is being checked against a new job length. */
  checkingTime: boolean
  formError: ReactNode
}

/** The request as it stands, ticket-style, with the button that sends it. */
export function BookingSummary({
  pro,
  offering,
  minutes,
  quote,
  start,
  city,
  formId,
  submitting,
  checkingTime,
  formError,
}: BookingSummaryProps) {
  const name = firstName(pro.displayName)
  const end = start && minutes ? new Date(Date.parse(start) + minutes * 60_000).toISOString() : null

  return (
    <section
      aria-labelledby="summary-heading"
      className="relative overflow-hidden rounded-2xl border bg-card shadow-md"
    >
      <div className="flex items-center gap-3 bg-feature px-5 py-4 text-feature-foreground sm:px-6">
        <UserAvatar name={pro.displayName} photoUrl={pro.photoUrl} size="sm" />
        <div className="min-w-0">
          <h2 id="summary-heading" className="font-semibold leading-tight">
            Your request to {name}
          </h2>
          <p className="truncate text-feature-foreground/80 text-sm">{pro.headline}</p>
        </div>
      </div>

      <dl className="grid gap-4 p-5 text-sm sm:p-6">
        <Row icon={Info} term="Service">
          {offering ? offering.title : <Missing>Choose a service</Missing>}
        </Row>
        <Row icon={CalendarClock} term="When">
          {start && end ? (
            <>
              <span className="block">{bookingDay(start, pro.timeZone)}</span>
              <span className="block tabular-nums">{timeRange(start, end, pro.timeZone)}</span>
            </>
          ) : (
            <Missing>Choose a time</Missing>
          )}
        </Row>
        <Row icon={Clock} term="How long">
          {minutes ? formatDuration(minutes) : <Missing>Depends on the service</Missing>}
        </Row>
        <Row icon={MapPin} term="Where">
          {city ? city : <Missing>Add the address</Missing>}
        </Row>
      </dl>

      <Perforation />

      <div className="p-5 sm:p-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="font-medium text-sm">{quote?.estimate ? 'Estimated price' : 'Price'}</p>
            <p className="text-muted-foreground text-sm">
              {quote ? quote.breakdown : 'Choose a service'}
            </p>
          </div>
          <div className="text-right">
            {quote?.estimate ? (
              <Badge variant="signal" className="mb-1">
                Estimate
              </Badge>
            ) : null}
            <p
              data-testid="summary-total"
              className="font-bold text-3xl tabular-nums tracking-tight"
            >
              {quote ? quote.total : '–'}
            </p>
          </div>
        </div>
        {quote?.estimate ? (
          <p className="mt-2 text-muted-foreground text-xs leading-relaxed">
            Hourly work is billed for the time it actually takes; this is the rate times the hours
            you chose.
          </p>
        ) : null}

        {formError ? <div className="mt-4">{formError}</div> : null}

        <Button
          type="submit"
          form={formId}
          size="lg"
          className="mt-5 w-full"
          disabled={submitting || checkingTime}
        >
          {submitting || checkingTime ? (
            <>
              <Loader2 aria-hidden="true" className="animate-spin" />
              {submitting ? 'Sending your request…' : 'Checking your time…'}
            </>
          ) : (
            <>
              <Send aria-hidden="true" />
              Send request
            </>
          )}
        </Button>
        <p className="mt-3 text-center text-muted-foreground text-xs leading-relaxed">
          Nothing is charged now. {name} accepts or declines, and times are in{' '}
          {zoneName(pro.timeZone)}.
        </p>
      </div>
    </section>
  )
}

function Row({
  icon: Icon,
  term,
  children,
}: {
  icon: typeof Info
  term: string
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-3">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <dt className="text-muted-foreground">{term}</dt>
        <dd className="break-words font-semibold">{children}</dd>
      </div>
    </div>
  )
}

function Missing({ children }: { children: ReactNode }) {
  return <span className="font-normal text-muted-foreground italic">{children}</span>
}
