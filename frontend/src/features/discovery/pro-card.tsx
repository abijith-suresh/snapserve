import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { onIntent } from '@/app/prefetch'
import { Perforation } from '@/components/ui/perforation'
import { Skeleton } from '@/components/ui/skeleton'
import { UserAvatar } from '@/components/user-avatar'
import { categoryTint } from '@/features/catalog/categories'
import { cn } from '@/lib/utils'
import { type ProviderCard, providerQuery } from './api'
import { startingPrice } from './format'
import { RatingLine } from './stars'

/**
 * A pro in the results, drawn as a job slip like the rest of the product: who they are above the
 * perforation, what they cost below. The whole card is one link, named by the pro.
 */
export function ProCard({ pro, linkState }: { pro: ProviderCard; linkState?: unknown }) {
  const price = startingPrice(pro.startingPrice)
  const queryClient = useQueryClient()

  return (
    <article className="group relative flex h-full flex-col rounded-2xl border bg-card shadow-xs transition-[border-color,box-shadow,translate] focus-within:ring-[3px] focus-within:ring-ring/50 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md motion-reduce:hover:translate-y-0">
      <div className="flex-1 p-5">
        <div className="flex items-start gap-4">
          <UserAvatar
            name={pro.displayName}
            photoUrl={pro.photoUrl}
            className="size-14 text-lg ring-2 ring-background"
            fallbackClassName={categoryTint(pro.categories[0]?.slug)}
          />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-lg leading-snug">
              <Link
                to={`/pros/${pro.id}`}
                {...onIntent(() => void queryClient.prefetchQuery(providerQuery(pro.id)))}
                state={linkState}
                className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
              >
                {pro.displayName}
              </Link>
            </h2>
            <RatingLine
              average={pro.rating.average}
              count={pro.rating.count}
              className="mt-1 text-sm"
            />
          </div>
        </div>
        <p className="mt-4 line-clamp-2 text-pretty text-muted-foreground leading-relaxed">
          {pro.headline}
        </p>
        {pro.cities.length > 0 ? (
          <p className="mt-3 truncate text-muted-foreground text-sm">
            <span className="sr-only">Works in </span>
            {pro.cities.map((city) => city.name).join(', ')}
          </p>
        ) : null}
      </div>

      <Perforation />

      <div className="p-5 leading-tight">
        <p>
          <span className="text-muted-foreground text-sm">From </span>
          <span className="font-bold text-2xl tabular-nums tracking-tight">{price.amount}</span>{' '}
          <span className="text-muted-foreground text-sm">{price.unit}</span>
        </p>
        {pro.bookable ? null : (
          <p className="mt-2 text-muted-foreground text-sm">Not taking bookings yet</p>
        )}
      </div>
    </article>
  )
}

/** The card's shape while results load, so the grid doesn't jump when they arrive. */
export function ProCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      data-slot="placeholder"
      className={cn('flex flex-col rounded-2xl border bg-card', className)}
    >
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
      <div className="p-5">
        <Skeleton className="h-8 w-36" />
      </div>
    </div>
  )
}
