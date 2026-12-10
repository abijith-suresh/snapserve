import { MapPin } from 'lucide-react'
import { Link } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import { VerifiedBadge } from '@/components/ui/verified-badge'
import { UserAvatar } from '@/components/user-avatar'
import { categoryIcon } from '@/features/catalog/categories'
import { cn } from '@/lib/utils'
import type { ProviderCard } from './api'
import { startingPrice } from './format'
import { RatingLine } from './stars'

const MAX_ICONS = 3

/**
 * A pro in the results, drawn as a job slip like the rest of the product: who they are above the
 * perforation, what they cost below. The whole card is one link, named by the pro.
 */
export function ProCard({ pro, linkState }: { pro: ProviderCard; linkState?: unknown }) {
  const price = startingPrice(pro.startingPrice)
  const shown = pro.categories.slice(0, MAX_ICONS)
  const more = pro.categories.length - shown.length

  return (
    <article className="group relative flex h-full flex-col rounded-2xl border bg-card shadow-xs transition-[border-color,box-shadow,translate] focus-within:ring-[3px] focus-within:ring-ring/50 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md motion-reduce:hover:translate-y-0">
      <div className="flex-1 p-5">
        <div className="flex items-start gap-4">
          <UserAvatar
            name={pro.displayName}
            photoUrl={pro.photoUrl}
            className="size-14 text-lg ring-2 ring-background"
          />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-lg leading-snug">
              <Link
                to={`/pros/${pro.id}`}
                state={linkState}
                className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
              >
                {pro.displayName}
              </Link>
            </h2>
            {pro.verified ? <VerifiedBadge className="mt-1" /> : null}
          </div>
        </div>
        <p className="mt-4 line-clamp-2 text-pretty text-muted-foreground leading-relaxed">
          {pro.headline}
        </p>
        <div className="mt-4 flex flex-col gap-1.5 text-sm">
          <RatingLine average={pro.rating.average} count={pro.rating.count} />
          {pro.cities.length > 0 ? (
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <MapPin aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">
                <span className="sr-only">Works in </span>
                {pro.cities.map((city) => city.name).join(', ')}
              </span>
            </span>
          ) : null}
        </div>
      </div>

      {/* Perforation: a dashed rule with a notch cut from each side. */}
      <div aria-hidden="true" className="relative h-0 border-t-2 border-dashed">
        <span className="absolute -top-3 -left-3 size-6 rounded-full border-r bg-background" />
        <span className="absolute -top-3 -right-3 size-6 rounded-full border-l bg-background" />
      </div>

      <div className="flex items-end justify-between gap-3 p-5">
        <p className="leading-tight">
          <span className="block text-muted-foreground text-xs">From</span>
          <span className="font-bold text-2xl tabular-nums tracking-tight">{price.amount}</span>{' '}
          <span className="text-muted-foreground text-sm">{price.unit}</span>
        </p>
        <ul aria-label="Services" className="flex items-center -space-x-1.5">
          {shown.map((category) => {
            const Icon = categoryIcon(category.slug)
            return (
              <li
                key={category.id}
                title={category.name}
                className="grid size-9 place-items-center rounded-full border-2 border-card bg-accent text-accent-foreground"
              >
                <Icon aria-hidden="true" className="size-4" />
                <span className="sr-only">{category.name}</span>
              </li>
            )
          })}
          {more > 0 ? (
            <li className="grid size-9 place-items-center rounded-full border-2 border-card bg-muted font-semibold text-muted-foreground text-xs">
              <span aria-hidden="true">+{more}</span>
              <span className="sr-only">
                {pro.categories
                  .slice(MAX_ICONS)
                  .map((category) => category.name)
                  .join(', ')}
              </span>
            </li>
          ) : null}
        </ul>
      </div>
    </article>
  )
}

/** The card's shape while results load, so the grid doesn't jump when they arrive. */
export function ProCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-col rounded-2xl border bg-card', className)}>
      <div className="flex-1 p-5">
        <div className="flex items-start gap-4">
          <Skeleton className="size-14 rounded-full" />
          <div className="flex-1 space-y-2 pt-1">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-20 rounded-full" />
          </div>
        </div>
        <Skeleton className="mt-5 h-4 w-full" />
        <Skeleton className="mt-2 h-4 w-4/5" />
        <Skeleton className="mt-5 h-4 w-1/2" />
        <Skeleton className="mt-2 h-4 w-2/5" />
      </div>
      <div className="border-t-2 border-dashed" />
      <div className="flex items-end justify-between p-5">
        <div className="space-y-2">
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-7 w-28" />
        </div>
        <Skeleton className="size-9 rounded-full" />
      </div>
    </div>
  )
}
