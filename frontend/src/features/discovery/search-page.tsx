import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownUp,
  ChevronDown,
  type LucideIcon,
  MapPin,
  Search,
  SearchX,
  Wrench,
  X,
} from 'lucide-react'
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
import { Page, PageHeading } from '@/components/layout/page'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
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
  // The tab's name. On the page itself the chips and the city box already say what is filtered.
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
      ? // The error below says it, and announces itself.
        ''
      : `${total.toLocaleString('en-IN')} ${total === 1 ? 'pro' : 'pros'}`

  return (
    <Page>
      <title>{`${heading} | SnapServe`}</title>

      <PageHeading title="Find a pro" />

      <SearchBar
        key={state.q}
        state={state}
        categories={categories.data}
        cities={cities.data}
        onSearch={(q) => go({ q })}
        onCategory={(slug, q) => go({ category: slug, q })}
        onCity={(slug, q) => go({ city: slug, q })}
      />

      <CategoryChips state={state} categories={categories.data} pending={categories.isPending} />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b pb-4">
        <p aria-live="polite" className="min-h-6 min-w-14 font-semibold tabular-nums">
          {/* Only read out: on screen it would be a word that the count then replaces. */}
          {results.isPending ? <span className="sr-only">{status}</span> : status}
        </p>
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
    </Page>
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

/** The value of a filter's "any" option. */
const ANY = ''

/** Roughly the widths of the seeded services' chips. */
const CHIP_WIDTHS = [
  'w-[5.5rem]',
  'w-[5.75rem]',
  'w-[5.25rem]',
  'w-[6.25rem]',
  'w-[5rem]',
  'w-[8.5rem]',
  'w-[6rem]',
  'w-[7rem]',
]

function SearchBar({
  state,
  categories,
  cities,
  onSearch,
  onCategory,
  onCity,
}: {
  state: SearchState
  categories: Category[] | undefined
  cities: City[] | undefined
  onSearch: (q: string) => void
  /** Changing a filter searches straight away, taking along any words typed but not yet sent. */
  onCategory: (slug: string | null, q: string) => void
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

      {/* A phone's stand-in for the chips below, which would push the results down. */}
      <FilterSelect
        id={`${ids}-service`}
        label="Service"
        icon={Wrench}
        any="All services"
        value={state.category}
        options={categories}
        onChange={(slug) => onCategory(slug, draft.trim())}
        className="sm:hidden"
      />

      <FilterSelect
        id={`${ids}-city`}
        label="City"
        icon={MapPin}
        any="Every city"
        value={state.city}
        options={cities}
        onChange={(slug) => onCity(slug, draft.trim())}
        className="sm:w-52 sm:border-l"
      />

      <Button type="submit" size="lg" className="sm:ml-2">
        <Search aria-hidden="true" />
        Search
      </Button>
    </form>
  )
}

/** A choice inside the search box. */
function FilterSelect({
  id,
  label,
  icon: Icon,
  any,
  value,
  options,
  onChange,
  className,
}: {
  id: string
  label: string
  icon: LucideIcon
  any: string
  value: string | null
  /** Undefined until they arrive. */
  options: { id: string; slug: string; name: string }[] | undefined
  onChange: (slug: string | null) => void
  className?: string
}) {
  return (
    <div className={cn('relative', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
      />
      <select
        id={id}
        value={value ?? ANY}
        onChange={(event) => onChange(event.target.value || null)}
        className="h-12 w-full appearance-none rounded-xl bg-transparent pr-10 pl-11 font-medium text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <option value={ANY}>{any}</option>
        {options?.map((item) => (
          <option key={item.id} value={item.slug}>
            {item.name}
          </option>
        ))}
        {value && !options?.some((item) => item.slug === value) ? (
          // Blank until the list arrives, so the box never names one thing and then another.
          <option value={value}>{options ? value : ''}</option>
        ) : null}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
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
    // Phones choose the service in the search box instead.
    <nav aria-label="Filter by service" className="mt-6 hidden sm:block">
      <ul className="flex flex-wrap gap-2">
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
                <Skeleton className={cn('h-11 rounded-full', width)} />
              </li>
            ))
          : null}
        {categories?.map((item) => (
          <li key={item.id}>
            <Chip
              to={searchHref(state, { category: item.slug })}
              active={state.category === item.slug}
              onLikely={() => prefetch({ category: item.slug })}
            >
              {item.name}
            </Chip>
          </li>
        ))}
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
        'inline-flex h-11 items-center whitespace-nowrap rounded-full border px-4 font-medium text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
        active
          ? 'border-foreground bg-foreground text-background'
          : 'bg-card hover:border-foreground/40'
      )}
    >
      {children}
    </Link>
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
      description={state.q ? <p>Check the spelling, or try a broader word.</p> : undefined}
      actions={
        widen[0] ? (
          <Button asChild>
            <Link to={widen[0].to}>{widen[0].label}</Link>
          </Button>
        ) : null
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
      actions={
        <Button onClick={retry} disabled={retrying}>
          {retrying ? 'Trying again…' : 'Try again'}
        </Button>
      }
    />
  )
}
