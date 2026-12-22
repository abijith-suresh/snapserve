import { ArrowLeft, Briefcase, CalendarDays, MapPin, UserX } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { VerifiedBadge } from '@/components/ui/verified-badge'
import { UserAvatar } from '@/components/user-avatar'
import { categoryIcon } from '@/features/catalog/categories'
import { ApiError } from '@/features/pro/api'
import { describePrice } from '@/features/pro/format'
import { type PublicOffering, type PublicProvider, useProvider } from './api'
import { AvailabilityCard } from './availability-card'
import { firstName, joined } from './format'
import { ReviewsSection } from './reviews-section'
import type { FromSearch } from './search-page'
import { RatingLine } from './stars'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A listed pro's public page: who they are, what they do and cost, when they're free. */
export function ProPage() {
  const { proId = '' } = useParams()
  return UUID.test(proId) ? <ProPageFor key={proId} proId={proId} /> : <NotListed />
}

function ProPageFor({ proId }: { proId: string }) {
  const pro = useProvider(proId)
  // Ahead of the data: a refetch that finds the pro gone leaves the old page in the cache.
  if (pro.error instanceof ApiError && pro.error.status === 404) return <NotListed />
  if (pro.data) return <Loaded pro={pro.data} />
  if (pro.isError) {
    return (
      <div className="mx-auto w-full max-w-2xl px-5 py-16 sm:px-8">
        <title>Pro | SnapServe</title>
        <ErrorState
          titleAs="h1"
          title="This pro’s page couldn’t be loaded"
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void pro.refetch()} disabled={pro.isFetching}>
              {pro.isFetching ? 'Trying again…' : 'Try again'}
            </Button>
          }
        />
      </div>
    )
  }
  return <ProPageSkeleton />
}

function BackLink() {
  const location = useLocation()
  const from = (location.state as Partial<FromSearch> | null)?.fromSearch
  return (
    <Link
      to={from !== undefined ? `/pros${from}` : '/pros'}
      className="inline-flex items-center gap-1.5 rounded-sm font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {from !== undefined ? 'Back to results' : 'All pros'}
    </Link>
  )
}

function Loaded({ pro }: { pro: PublicProvider }) {
  const name = firstName(pro.displayName)
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-6 pb-16 sm:px-8 lg:pt-10 lg:pb-24">
      <title>{`${pro.displayName}, ${pro.headline} | SnapServe`}</title>
      <BackLink />

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
        <header className="lg:col-start-1">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7">
            <UserAvatar
              name={pro.displayName}
              photoUrl={pro.photoUrl}
              size="xl"
              className="size-24 shadow-md ring-4 ring-card sm:size-32 [&_[data-slot=avatar-fallback]]:text-4xl"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h1 className="font-bold text-headline">{pro.displayName}</h1>
                {pro.verified ? <VerifiedBadge /> : null}
              </div>
              <p className="mt-2 text-lead text-muted-foreground">{pro.headline}</p>
              <RatingLine
                average={pro.rating.average}
                count={pro.rating.count}
                className="mt-3 text-sm"
              />
            </div>
          </div>

          <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-3 text-sm">
            <Fact icon={MapPin} term="Works in">
              {pro.cities.map((city) => city.name).join(', ')}
            </Fact>
            {pro.yearsExperience !== undefined && pro.yearsExperience !== null ? (
              <Fact icon={Briefcase} term="Experience">
                {pro.yearsExperience === 0
                  ? 'New to the trade'
                  : `${pro.yearsExperience} ${pro.yearsExperience === 1 ? 'year' : 'years'}`}
              </Fact>
            ) : null}
            <Fact icon={CalendarDays} term="On SnapServe since">
              {joined(pro.memberSince)}
            </Fact>
          </dl>
        </header>

        <aside className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <AvailabilityCard pro={pro} />
        </aside>

        <div className="grid gap-12 lg:col-start-1">
          <section aria-labelledby="services-heading">
            <h2 id="services-heading" className="font-bold text-title">
              Services and prices
            </h2>
            <ul className="mt-5 grid gap-4">
              {pro.offerings.map((offering) => (
                <li key={offering.id}>
                  <OfferingRow offering={offering} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="about-heading">
            <h2 id="about-heading" className="font-bold text-title">
              About {name}
            </h2>
            <p className="mt-4 max-w-prose whitespace-pre-line break-words text-lg leading-relaxed">
              {pro.bio}
            </p>
          </section>

          <ReviewsSection pro={pro} />
        </div>
      </div>
    </div>
  )
}

function Fact({
  icon: Icon,
  term,
  children,
}: {
  icon: typeof MapPin
  term: string
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div>
        <dt className="text-muted-foreground">{term}</dt>
        <dd className="font-semibold">{children}</dd>
      </div>
    </div>
  )
}

function OfferingRow({ offering }: { offering: PublicOffering }) {
  const Icon = categoryIcon(offering.category.slug)
  const price = describePrice(offering)
  return (
    <article className="flex gap-5 rounded-2xl border bg-card p-5">
      <span className="hidden size-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground sm:grid">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        {/* Title and price share a row at every width, so the cost is never below the fold. */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-muted-foreground text-sm">
              <Icon aria-hidden="true" className="size-4 sm:hidden" />
              {offering.category.name}
            </p>
            <h3 className="mt-0.5 break-words font-semibold text-lg leading-snug">
              {offering.title}
            </h3>
          </div>
          <p className="shrink-0 text-right leading-tight">
            <span className="block font-bold text-2xl tabular-nums tracking-tight">
              {price.amount}
            </span>
            <span className="text-muted-foreground text-sm">{price.unit}</span>
          </p>
        </div>
        {price.detail ? (
          <p className="mt-2 font-medium text-sm tabular-nums">{price.detail}</p>
        ) : null}
        {offering.description ? (
          <p className="mt-2 whitespace-pre-line break-words text-muted-foreground leading-relaxed">
            {offering.description}
          </p>
        ) : null}
      </div>
    </article>
  )
}

function NotListed() {
  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-16 sm:px-8">
      <title>Pro not found | SnapServe</title>
      <EmptyState
        titleAs="h1"
        icon={UserX}
        title="This pro isn’t listed"
        description={
          <p>
            They may have paused their services for now, or the link may be wrong. Plenty of other
            pros are ready to help.
          </p>
        }
        actions={
          <Button asChild>
            <Link to="/pros">Find a pro</Link>
          </Button>
        }
      />
    </div>
  )
}

function ProPageSkeleton() {
  return (
    <div role="status" className="mx-auto w-full max-w-6xl px-5 pt-6 pb-16 sm:px-8 lg:pt-10">
      <span className="sr-only">Loading the pro’s page</span>
      <Skeleton className="h-4 w-24" />
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
        <div>
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7">
            <Skeleton className="size-24 rounded-full sm:size-32" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-32" />
            </div>
          </div>
          <div className="mt-12 space-y-4">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        </div>
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    </div>
  )
}
