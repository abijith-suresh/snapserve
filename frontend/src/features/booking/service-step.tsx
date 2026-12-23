import { type Ref, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { FieldError, SelectField } from '@/features/auth/form-fields'
import type { ProviderSlots, PublicOffering, PublicProvider } from '@/features/discovery/api'
import { describePrice, formatDuration } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import { hourlyLengths, type Quote } from './quote'
import { TimePicker } from './time-picker'

export interface ServiceStepProps {
  pro: PublicProvider
  offering: PublicOffering | null
  minutes: number | null
  price: Quote | null
  errors: { service?: string; length?: string; time?: string }
  onService: (id: string) => void
  onLength: (minutes: number) => void
  times: {
    slots: ProviderSlots | undefined
    pending: boolean
    failed: boolean
    stale: boolean
    onRetry: () => void
    date: string | null
    start: string | null
    onDate: (date: string) => void
    onStart: (start: string, date: string) => void
  }
  servicesRef: Ref<HTMLFieldSetElement>
  startsRef: Ref<HTMLFieldSetElement>
}

/** What they need, for how long if it's hourly, and when. */
export function ServiceStep({
  pro,
  offering,
  minutes,
  price,
  errors,
  onService,
  onLength,
  times,
  servicesRef,
  startsRef,
}: ServiceStepProps) {
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-10">
      <ServiceChoice
        offerings={pro.offerings}
        selected={offering}
        error={errors.service}
        onSelect={onService}
        listRef={servicesRef}
      />

      {offering?.pricingType === 'HOURLY' ? (
        <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
          <SelectField
            id="booking-length"
            label="Length"
            className="w-full sm:w-56"
            value={minutes ?? ''}
            error={errors.length}
            announceError
            onChange={(event) => onLength(Number(event.target.value))}
          >
            {hourlyLengths(offering.minimumDurationMinutes ?? 30).map((length) => (
              <option key={length} value={length}>
                {formatDuration(length)}
              </option>
            ))}
          </SelectField>
          {price ? (
            <p aria-live="polite" className="pb-2.5">
              <span className="font-bold text-lg tabular-nums">{price.total}</span>{' '}
              <span className="text-muted-foreground text-sm">estimate</span>
            </p>
          ) : null}
        </div>
      ) : null}

      {minutes ? (
        <TimePicker {...times} timeZone={pro.timeZone} error={errors.time} startsRef={startsRef} />
      ) : null}
    </div>
  )
}

/**
 * The chosen service as one line with a way to change it; the list of services when none is chosen
 * or the person asks. The list stays open once shown, so arrow keys can move through it.
 */
function ServiceChoice({
  offerings,
  selected,
  error,
  onSelect,
  listRef,
}: {
  offerings: PublicOffering[]
  selected: PublicOffering | null
  error?: string
  onSelect: (id: string) => void
  listRef: Ref<HTMLFieldSetElement>
}) {
  const [open, setOpen] = useState(selected === null)
  const asked = useRef(false)
  const list = useRef<HTMLDivElement>(null)
  const expanded = open || selected === null
  useEffect(() => {
    if (selected === null) setOpen(true)
  }, [selected])
  useEffect(() => {
    if (!open || !asked.current) return
    asked.current = false
    list.current?.querySelector<HTMLInputElement>('input:checked')?.focus()
  }, [open])

  if (!expanded && selected) {
    return (
      <div className="flex items-start gap-6">
        <div className="min-w-0">
          <p className="break-words font-semibold text-lg leading-snug">{selected.title}</p>
          <p className="text-muted-foreground tabular-nums">{priceLine(selected)}</p>
        </div>
        {offerings.length > 1 ? (
          <Button
            type="button"
            variant="link"
            className="h-11 shrink-0 px-0"
            aria-label="Change service"
            onClick={() => {
              asked.current = true
              setOpen(true)
            }}
          >
            Change
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <fieldset
      ref={listRef}
      aria-describedby={error ? 'service-error' : undefined}
      className="min-w-0"
    >
      <legend className="mb-2 font-medium text-sm">Service</legend>
      {/* Two or four go in twos, so none is left on a row of its own. */}
      <div
        ref={list}
        className={cn(
          'grid gap-2 sm:grid-cols-2',
          offerings.length !== 2 && offerings.length !== 4 && 'lg:grid-cols-3'
        )}
      >
        {offerings.map((item) => (
          <label
            key={item.id}
            className={cn(
              'flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
              item.id === selected?.id
                ? 'border-primary bg-accent text-accent-foreground'
                : 'bg-card hover:border-foreground/40'
            )}
          >
            <input
              type="radio"
              name="service"
              value={item.id}
              checked={item.id === selected?.id}
              onChange={() => onSelect(item.id)}
              className="size-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 flex-1">
              <span className="block break-words font-semibold">{item.title}</span>
              <span className="block text-sm tabular-nums">{priceLine(item)}</span>
            </span>
          </label>
        ))}
      </div>
      {error ? (
        <div className="mt-2">
          <FieldError id="service-error" role="alert">
            {error}
          </FieldError>
        </div>
      ) : null}
    </fieldset>
  )
}

function priceLine(offering: PublicOffering): string {
  const price = describePrice(offering)
  return offering.pricingType === 'HOURLY' ? `${price.amount} ${price.unit}` : price.amount
}
