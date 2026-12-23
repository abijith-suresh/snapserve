import { useQueryClient } from '@tanstack/react-query'
import { ArrowDownUp, ChevronDown, MapPin, Search, SearchX, X } from 'lucide-react'
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router'
import { onIntent } from '@/app/prefetch'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { categoryIcon } from '@/features/catalog/categories'
import {
  ApiError,
  type Category,
  type City,
  useCategories,
  useCities,
  useRefreshCatalogOnRejection,
} from '@/features/pro/api'
import { cn } from '@/lib/utils'
import { isProblem } from '@/shared/api/client'
import { searchQuery, useProviderSearch } from './api'
import { Pagination } from './pagination'
import { ProCard, ProCardSkeleton } from './pro-card'
import {
  hasFilters,
  MAX_QUERY_LENGTH,
  PAGE_SIZE,
  readSearch,
  type SearchState,
  SORT_OPTIONS,
  type Sort,
  searchHref,
} from './search-state'

/** Where a pro's page links back to: the search the visitor came from. */
export interface FromSearch {
  fromSearch: string
}

/** Browse and search listed pros. Every filter lives in the URL. */
export function SearchPage() {
  const [params] = useSearchParams()
  const state = readSearch(params)
  const navigate = useNavigate()
  const location = useLocation()
  const categories = useCategories()
  const cities = useCities()
  const results = useProviderSearch(state)

  const category = categories.data?.find((item) => item.slug === state.category)
  const city = cities.data?.find((item) => item.slug === state.city)
  // A filtered link opened cold knows only slugs. Names show once they arrive, rather than a
  // stand-in that would then change.
  const naming =
    (state.category !== null && categories.isPending) || (state.city !== null && cities.isPending)
  const heading = headingFor(category?.name ?? null, city?.name ?? null)

  const go = (change: Partial<SearchState>) => navigate(searchHref(state, change))

  // A new page of results starts at the top, as a new page would. Back and forward are left to the
  // router's scroll restoration.
  const navigationType = useNavigationType()
  const lastPage = useRef(state.page)
  useEffect(() => {
    if (lastPage.current !== state.page && navigationType === 'PUSH') window.scrollTo({ top: 0 })
    lastPage.current = state.page
  }, [state.page, navigationType])

  const data = results.data
  const total = data?.totalItems ?? 0
  // What the results on screen were searched with: the previous filters until new ones arrive.
  const shown = data?.search ?? state
  const shownCategory = categories.data?.find((item) => item.slug === shown.category)
  const shownCity = cities.data?.find((item) => item.slug === shown.city)
  const status = results.isPending
    ? 'Searching for pros'
    : results.isError
      ? 'The search didn’t work'
      : `${total.toLocaleString('en-IN')} ${total === 1 ? 'pro' : 'pros'}`

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-10 pb-16 sm:px-8 lg:pt-14 lg:pb-24">
      <title>{`${heading} | SnapServe`}</title>

      <h1 className="max-w-3xl font-bold text-headline">
        {naming ? <span className="invisible">Find a pro</span> : heading}
      </h1>

      <SearchBar
        key={state.q}
        state={state}
        cities={cities.data}
        onSearch={(q) => go({ q })}
        onCity={(slug, q) => go({ city: slug, q })}
      />

      <CategoryChips state={state} categories={categories.data} pending={categories.isPending} />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p aria-live="polite" className="min-h-6 min-w-14 font-semibold tabular-nums">
            {/* Only read out: on screen it would be a word that the count then replaces. */}
            {results.isPending ? <span className="sr-only">{status}</span> : status}
          </p>
          {naming ? null : <ActiveFilters state={state} category={category} city={city} />}
        </div>
        <SortSelect value={state.sort} onChange={(sort) => go({ sort })} />
      </div>

      <section aria-label="Results" aria-busy={results.isFetching} className="mt-8">
        {results.isPending ? (
          <ResultsGrid>
            {Array.from({ length: 6 }, (_, index) => (
              <li key={index}>
                <ProCardSkeleton className="h-full" />
              </li>
            ))}
          </ResultsGrid>
        ) : results.isError ? (
          <SearchError
            error={results.error}
            state={state}
            retry={() => void results.refetch()}
            retrying={results.isFetching}
          />
        ) : data && data.items.length > 0 ? (
          <>
            <ResultsGrid data-stale={results.isPlaceholderData}>
              {data.items.map((pro) => (
                <li key={pro.id}>
                  <ProCard
                    pro={pro}
                    linkState={{ fromSearch: location.search } satisfies FromSearch}
                  />
                </li>
              ))}
            </ResultsGrid>
            <Pagination
              page={state.page}
              totalPages={data.totalPages}
              href={(page) => searchHref(state, { page })}
            />
          </>
        ) : data && shown.page > 1 && data.totalItems > 0 ? (
          <EmptyState
            icon={SearchX}
            title="There’s no page that far"
            description={<p>The results have fewer pages now. Start again from the first.</p>}
            actions={
              <Button asChild>
                <Link to={searchHref(shown, { page: 1 })}>Go to page 1</Link>
              </Button>
            }
          />
        ) : (
          <NoMatches state={shown} category={shownCategory} city={shownCity} />
        )}
      </section>
      <p className="sr-only">Up to {PAGE_SIZE} pros are shown on each page.</p>
    </div>
  )
}

function headingFor(category: string | null, city: string | null): string {
  if (category && city) return `${category} pros in ${city}`
  if (category) return `${category} pros`
  if (city) return `Pros in ${city}`
  return 'Find a pro'
}

function ResultsGrid({ className, ...props }: ComponentProps<'ul'>) {
  return <ul className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3', className)} {...props} />
}

const ANY_CITY = ''

/** Roughly the widths of the seeded services' chips. */
const CHIP_WIDTHS = [
  'w-28',
  'w-[7.25rem]',
  'w-[6.75rem]',
  'w-32',
  'w-[7.5rem]',
  'w-44',
  'w-[8.25rem]',
  'w-36',
]

function SearchBar({
  state,
  cities,
  onSearch,
  onCity,
}: {
  state: SearchState
  cities: City[] | undefined
  onSearch: (q: string) => void
  /** Changing city searches straight away, taking along any words typed but not yet sent. */
  onCity: (slug: string | null, q: string) => void
}) {
  // Keyed on the URL's keywords by the parent, so back and forward reset what's typed.
  const [draft, setDraft] = useState(state.q)
  const inputRef = useRef<HTMLInputElement>(null)
  const ids = useId()

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSearch(draft.trim())
  }

  return (
    <form
      role="search"
      aria-label="Pros"
      onSubmit={onSubmit}
      className="mt-8 grid gap-2 rounded-2xl border bg-card p-2 shadow-md sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-0"
    >
      <div className="relative">
        <label htmlFor={`${ids}-q`} className="sr-only">
          Search by name or job
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <input
          ref={inputRef}
          id={`${ids}-q`}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          maxLength={MAX_QUERY_LENGTH}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Try “leaking tap” or “AC service”"
          className="h-12 w-full rounded-xl bg-transparent pr-11 pl-11 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-search-cancel-button]:hidden"
        />
        {draft ? (
          <button
            type="button"
            onClick={() => {
              setDraft('')
              if (state.q) onSearch('')
              inputRef.current?.focus()
            }}
            className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <X aria-hidden="true" className="size-4" />
            <span className="sr-only">Clear the search words</span>
          </button>
        ) : null}
      </div>

      <div className="relative sm:border-l">
        <label htmlFor={`${ids}-city`} className="sr-only">
          City
        </label>
        <MapPin
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
        />
        <select
          id={`${ids}-city`}
          value={state.city ?? ANY_CITY}
          onChange={(event) => onCity(event.target.value || null, draft.trim())}
          className="h-12 w-full appearance-none rounded-xl bg-transparent pr-10 pl-11 font-medium text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-52"
        >
          <option value={ANY_CITY}>Every city</option>
          {cities?.map((item) => (
            <option key={item.id} value={item.slug}>
              {item.name}
            </option>
          ))}
          {state.city && !cities?.some((item) => item.slug === state.city) ? (
            // Blank until the cities arrive, so the box never names one place and then another.
            <option value={state.city}>{cities ? state.city : ''}</option>
          ) : null}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>

      <Button type="submit" size="lg" className="sm:ml-2">
        <Search aria-hidden="true" />
        Search
      </Button>
    </form>
  )
}

function CategoryChips({
  state,
  categories,
  pending,
}: {
  state: SearchState
  categories: Category[] | undefined
  pending: boolean
}) {
  const queryClient = useQueryClient()
  const prefetch = (change: Partial<SearchState>) => {
    const href = new URL(searchHref(state, change), window.location.origin)
    void queryClient.prefetchQuery(searchQuery(readSearch(href.searchParams)))
  }
  return (
    <nav
      aria-label="Filter by service"
      // One scrolling row on smaller screens (thin scrollbar for mouse users); wraps from lg up,
      // where the fade would only hide chips that are already visible.
      className="-mx-5 mt-6 overflow-x-auto px-5 [mask-image:linear-gradient(to_right,transparent,black_1.25rem,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] pointer-fine:[scrollbar-width:thin] sm:-mx-8 sm:px-8 lg:mx-0 lg:overflow-visible lg:px-0 lg:[mask-image:none]"
    >
      <ul className="flex w-max gap-2 pb-1 lg:w-auto lg:flex-wrap">
        <li>
          <Chip
            to={searchHref(state, { category: null })}
            active={state.category === null}
            onLikely={() => prefetch({ category: null })}
          >
            All services
          </Chip>
        </li>
        {pending
          ? // Stand-ins that wrap as the real chips do, so the results don't move down later.
            CHIP_WIDTHS.map((width) => (
              <li key={width} aria-hidden="true">
                <Skeleton className={cn('h-10 rounded-full', width)} />
              </li>
            ))
          : null}
        {categories?.map((item) => {
          const Icon = categoryIcon(item.slug)
          return (
            <li key={item.id}>
              <Chip
                to={searchHref(state, { category: item.slug })}
                active={state.category === item.slug}
                onLikely={() => prefetch({ category: item.slug })}
              >
                <Icon aria-hidden="true" className="size-4" />
                {item.name}
              </Chip>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function Chip({
  to,
  active,
  onLikely,
  children,
}: {
  to: string
  active: boolean
  onLikely: () => void
  children: ReactNode
}) {
  return (
    <Link
      to={to}
      {...onIntent(onLikely)}
      aria-current={active ? 'true' : undefined}
      className={cn(
        'inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border px-4 font-medium text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active
          ? 'border-foreground bg-foreground text-background'
          : 'bg-card hover:border-foreground/40'
      )}
    >
      {children}
    </Link>
  )
}

function ActiveFilters({
  state,
  category,
  city,
}: {
  state: SearchState
  category: Category | undefined
  city: City | undefined
}) {
  if (!hasFilters(state)) return null
  const pills: { label: string; remove: Partial<SearchState> }[] = []
  if (state.q) pills.push({ label: `“${state.q}”`, remove: { q: '' } })
  if (state.category)
    pills.push({ label: category?.name ?? state.category, remove: { category: null } })
  if (state.city) pills.push({ label: city?.name ?? state.city, remove: { city: null } })
  return (
    <ul aria-label="Filters" className="flex flex-wrap items-center gap-2">
      {pills.map((pill) => (
        <li key={pill.label}>
          <Link
            to={searchHref(state, pill.remove)}
            className="inline-flex h-8 max-w-[16rem] items-center gap-1.5 rounded-full bg-accent pr-2 pl-3 font-medium text-accent-foreground text-sm outline-none transition-colors hover:bg-accent/70 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className="truncate">{pill.label}</span>
            <X aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only">(remove)</span>
          </Link>
        </li>
      ))}
      {pills.length > 1 ? (
        <li>
          <Link
            to="/pros"
            className="rounded-sm px-1 font-semibold text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Clear all
          </Link>
        </li>
      ) : null}
    </ul>
  )
}

function SortSelect({ value, onChange }: { value: Sort; onChange: (sort: Sort) => void }) {
  const id = useId()
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="flex items-center gap-1.5 text-muted-foreground text-sm">
        <ArrowDownUp aria-hidden="true" className="size-4" />
        Sort by
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value as Sort)}
          className="h-10 appearance-none rounded-lg border border-input bg-card pr-9 pl-3 font-semibold text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>
    </div>
  )
}

function NoMatches({
  state,
  category,
  city,
}: {
  state: SearchState
  category: Category | undefined
  city: City | undefined
}) {
  if (!hasFilters(state)) {
    return (
      <EmptyState
        icon={SearchX}
        title="No pros are listed yet"
        description={<p>Pros appear here as soon as they finish setting up. Check back soon.</p>}
        actions={
          <Button asChild variant="outline">
            <Link to="/become-a-pro">Offer your services</Link>
          </Button>
        }
      />
    )
  }
  const widen: { label: string; to: string }[] = []
  if (state.q)
    widen.push({ label: `Search without “${state.q}”`, to: searchHref(state, { q: '' }) })
  if (state.city) widen.push({ label: 'Try every city', to: searchHref(state, { city: null }) })
  if (state.category)
    widen.push({ label: 'Try every service', to: searchHref(state, { category: null }) })

  const what = category ? `${category.name.toLowerCase()} pros` : 'pros'
  const where = city ? ` in ${city.name}` : ''
  return (
    <EmptyState
      icon={SearchX}
      title={`No ${what}${where} match`}
      description={
        <p>
          {state.q
            ? 'Check the spelling, or try a broader word such as the kind of job.'
            : 'Nobody is listed for this yet. Try a nearby city or another service.'}
        </p>
      }
      actions={
        <>
          {widen.map((item, index) => (
            <Button key={item.to} asChild variant={index === 0 ? 'default' : 'outline'}>
              <Link to={item.to}>{item.label}</Link>
            </Button>
          ))}
        </>
      }
    />
  )
}

function SearchError({
  error,
  state,
  retry,
  retrying,
}: {
  error: Error
  state: SearchState
  retry: () => void
  retrying: boolean
}) {
  const fields =
    error instanceof ApiError && error.status === 400 && isProblem(error.problem)
      ? (error.problem.fieldErrors ?? {})
      : null
  // The link may be old, or the list these filters came from may be.
  const refreshCatalog = useRefreshCatalogOnRejection()
  useEffect(() => {
    if (error instanceof ApiError) refreshCatalog(error.problem)
  }, [error, refreshCatalog])
  if (fields && ('category' in fields || 'city' in fields)) {
    const which = 'category' in fields ? 'service' : 'city'
    return (
      <EmptyState
        icon={SearchX}
        title={`That ${which} isn’t listed`}
        description={<p>The link may be old. Choose from the list instead.</p>}
        actions={
          <Button asChild>
            <Link
              to={searchHref(state, 'category' in fields ? { category: null } : { city: null })}
            >
              {which === 'service' ? 'See every service' : 'See every city'}
            </Link>
          </Button>
        }
      />
    )
  }
  return (
    <ErrorState
      title="Pros couldn’t be loaded"
      description={<p>Check your connection and try again. Your filters are kept.</p>}
      actions={
        <Button onClick={retry} disabled={retrying}>
          {retrying ? 'Trying again…' : 'Try again'}
        </Button>
      }
    />
  )
}
