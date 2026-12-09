import { SearchX } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { findCategory, SERVICE_CATEGORIES } from '@/features/catalog/categories'
import { cn } from '@/lib/utils'

/** Placeholder for pro search, which is built in #24. */
export function BrowsePage() {
  const [params] = useSearchParams()
  const category = findCategory(params.get('category'))

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-16">
      <title>{category ? `${category.name} pros | SnapServe` : 'Find a pro | SnapServe'}</title>
      <h1 className="font-bold text-headline">
        {category ? `${category.name} pros` : 'Find a pro'}
      </h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        Choose a service to narrow things down.
      </p>

      <nav
        aria-label="Filter by service"
        className="-mx-5 mt-8 overflow-x-auto px-5 sm:mx-0 sm:px-0"
      >
        <ul className="flex w-max gap-2 pb-1 sm:w-auto sm:flex-wrap">
          <li>
            <CategoryChip to="/pros" label="All services" active={!category} />
          </li>
          {SERVICE_CATEGORIES.map((item) => (
            <li key={item.slug}>
              <CategoryChip
                to={`/pros?category=${item.slug}`}
                label={item.name}
                active={category?.slug === item.slug}
              />
            </li>
          ))}
        </ul>
      </nav>

      <EmptyState
        className="mt-10"
        icon={SearchX}
        title="Pro listings are on the way"
        description={
          <p>
            Search by service and city is still being built. Once it’s live,{' '}
            {category ? `${category.name.toLowerCase()} pros` : 'pros for every service'} will show
            up here.
          </p>
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/">Back to home</Link>
          </Button>
        }
      />
    </div>
  )
}

function CategoryChip({ to, label, active }: { to: string; label: string; active: boolean }) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'inline-flex h-10 items-center whitespace-nowrap rounded-full border px-4 font-medium text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active
          ? 'border-foreground bg-foreground text-background'
          : 'bg-card hover:border-foreground/40'
      )}
    >
      {label}
    </Link>
  )
}
