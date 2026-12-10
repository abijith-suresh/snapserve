import { MapPin } from 'lucide-react'
import { useId } from 'react'
import { UserAvatar } from '@/components/user-avatar'
import { categoryIcon } from '@/features/catalog/categories'
import { cn } from '@/lib/utils'
import type { Category } from './api'
import { describePrice, parsePrice } from './format'
import type { OfferingValues } from './schemas'

interface OfferingPreviewProps {
  values: OfferingValues
  category: Category | undefined
  proName: string
  cityNames: string[]
  className?: string
}

/**
 * The offering as customers will read it, redrawn as the pro types. It uses the same tear-off slip
 * as the landing page's example request, so the pro recognises it when they later see bookings.
 */
export function OfferingPreview({
  values,
  category,
  proName,
  cityNames,
  className,
}: OfferingPreviewProps) {
  const Icon = categoryIcon(category?.slug)
  const price = parsePrice(values.price)
  const hasPrice = Number.isFinite(price) && price > 0
  const fixed = values.pricingType === 'FIXED'
  const priced = hasPrice
    ? describePrice({
        pricingType: values.pricingType,
        price,
        durationMinutes: fixed ? Number(values.durationMinutes) || null : null,
        minimumDurationMinutes: fixed ? null : Number(values.minimumDurationMinutes) || null,
      })
    : null
  const title = values.title.trim()
  const description = values.description.trim()
  const captionId = useId()

  return (
    <figure aria-labelledby={captionId} className={className}>
      <div className="rounded-2xl border bg-card shadow-md">
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
              <Icon aria-hidden="true" className="size-5" />
            </span>
            <p className="text-muted-foreground text-sm">{category?.name ?? 'Category'}</p>
          </div>
          <p
            className={cn(
              'mt-4 break-words font-semibold text-xl leading-snug',
              !title && 'text-muted-foreground/70'
            )}
          >
            {title || 'Your service title'}
          </p>
          {description ? (
            <p className="mt-2 line-clamp-3 whitespace-pre-line break-words text-muted-foreground text-sm leading-relaxed">
              {description}
            </p>
          ) : null}

          <div className="mt-5 flex items-center gap-3">
            <UserAvatar name={proName} />
            <div className="min-w-0 text-sm leading-tight">
              <p className="truncate font-semibold">{proName}</p>
              {cityNames.length > 0 ? (
                <p className="mt-0.5 flex items-center gap-1 truncate text-muted-foreground">
                  <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="truncate">{cityNames.join(', ')}</span>
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {/* Perforation: a dashed rule with a notch cut from each side. */}
        <div aria-hidden="true" className="relative h-0 border-t-2 border-dashed">
          <span className="absolute -top-3 -left-3 size-6 rounded-full border-r bg-background" />
          <span className="absolute -top-3 -right-3 size-6 rounded-full border-l bg-background" />
        </div>

        <div className="p-5 sm:p-6">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span
              className={cn(
                'font-bold text-3xl tabular-nums tracking-tight',
                !priced && 'text-muted-foreground/70'
              )}
            >
              {priced?.amount ?? '₹ —'}
            </span>
            <span className="text-muted-foreground">
              {priced?.unit ?? (fixed ? 'fixed price' : 'per hour')}
            </span>
          </p>
          {priced?.detail ? <p className="mt-1.5 text-sm">{priced.detail}</p> : null}
          {!fixed ? (
            <p className="mt-3 text-muted-foreground text-xs leading-relaxed">
              Customers choose how many hours to book and see the total as an estimate.
            </p>
          ) : null}
        </div>
      </div>
      <figcaption id={captionId} className="mt-4 text-center text-muted-foreground text-sm">
        How customers will see this service
      </figcaption>
    </figure>
  )
}
