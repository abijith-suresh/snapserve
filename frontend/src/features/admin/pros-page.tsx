import { BadgeCheck, SearchX } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { VerifiedBadge } from '@/components/ui/verified-badge'
import { UserAvatar } from '@/components/user-avatar'
import { joined } from '@/features/discovery/format'
import { Pagination } from '@/features/discovery/pagination'
import { RatingLine } from '@/features/discovery/stars'
import { formatDuration, formatInr } from '@/features/pro/format'
import { type AdminPro, useAdminPros, verification } from './api'
import {
  ActionButton,
  type Confirmation,
  ConfirmDialog,
  FilterLinks,
  ListState,
  PageHeading,
  useFilterHref,
  usePageNumber,
} from './parts'

export function ProsPage() {
  const [params] = useSearchParams()
  const verified = params.get('show') === 'verified'
  const page = usePageNumber()
  const pros = useAdminPros(verified, page)
  const href = useFilterHref()
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)

  const askRevoke = (pro: AdminPro) =>
    setConfirmation({
      title: `Revoke ${pro.displayName}’s Verified badge?`,
      description: (
        <p>
          The badge disappears from search and their page straight away. Nothing else changes, and
          you can grant it again.
        </p>
      ),
      confirm: 'Revoke badge',
      sending: 'Revoking…',
      done: `${pro.displayName} is no longer verified.`,
      run: () => verification(pro.id, false),
    })

  return (
    <>
      <PageHeading
        title="Pros to verify"
        lead="The Verified badge says SnapServe has looked at this pro. Grant it when what they offer holds up."
      />
      <div className="mt-6">
        <FilterLinks
          label="Which pros"
          options={[
            { label: 'Waiting', to: href({ show: null }), active: !verified },
            { label: 'Verified', to: href({ show: 'verified' }), active: verified },
          ]}
        />
      </div>
      <div className="mt-6">
        <ListState query={pros} label="pros">
          {(data) =>
            data.items.length === 0 ? (
              data.totalItems > 0 ? (
                <PastTheEnd to={href({})} />
              ) : (
                <EmptyState
                  icon={BadgeCheck}
                  title={verified ? 'Nobody is verified yet' : 'Nobody is waiting'}
                  description={
                    <p>
                      {verified
                        ? 'Pros you verify are listed here, so you can revoke the badge.'
                        : 'New pros appear here once they finish setting up.'}
                    </p>
                  }
                />
              )
            ) : (
              <>
                <ul className="grid gap-4">
                  {data.items.map((pro) => (
                    <li key={pro.id}>
                      <ProRow pro={pro} onRevoke={() => askRevoke(pro)} />
                    </li>
                  ))}
                </ul>
                <Pagination
                  page={page}
                  totalPages={data.totalPages}
                  href={(next) => href(next === 1 ? {} : { page: String(next) })}
                />
              </>
            )
          }
        </ListState>
      </div>
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  )
}

export function PastTheEnd({ to }: { to: string }) {
  return (
    <EmptyState
      icon={SearchX}
      title="There’s no page that far"
      description={<p>The list is shorter now.</p>}
      actions={
        <Button asChild>
          <Link to={to}>Go to page 1</Link>
        </Button>
      }
    />
  )
}

function ProRow({ pro, onRevoke }: { pro: AdminPro; onRevoke: () => void }) {
  const facts = [
    `Joined ${joined(pro.joinedAt)}`,
    pro.yearsExperience === undefined || pro.yearsExperience === null
      ? null
      : `${pro.yearsExperience} ${pro.yearsExperience === 1 ? 'year' : 'years'} of experience`,
    pro.cities.map((city) => city.name).join(', '),
  ].filter(Boolean)

  return (
    <article className="rounded-xl border bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start gap-4">
        <UserAvatar name={pro.displayName} photoUrl={pro.photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 font-semibold text-lg leading-tight">
            {pro.listed ? (
              <Link
                to={`/pros/${pro.id}`}
                className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {pro.displayName}
              </Link>
            ) : (
              pro.displayName
            )}
            {pro.verifiedAt ? <VerifiedBadge /> : null}
            {pro.suspended ? <Badge variant="destructive">Suspended</Badge> : null}
            {!pro.suspended && !pro.listed ? <Badge variant="secondary">Not listed</Badge> : null}
          </h2>
          <p className="mt-1">{pro.headline}</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-sm">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
            <li>
              <RatingLine average={pro.rating} count={pro.reviewCount} />
            </li>
          </ul>
        </div>
        <div className="flex w-full sm:w-auto [&>button]:w-full sm:[&>button]:w-auto">
          {pro.verifiedAt ? (
            <Button
              variant="outline"
              aria-label={`Revoke ${pro.displayName}’s badge`}
              onClick={onRevoke}
            >
              Revoke badge
            </Button>
          ) : (
            <ActionButton
              action={() => verification(pro.id, true)}
              done={`${pro.displayName} is now verified.`}
              label={`Verify ${pro.displayName}`}
            >
              <BadgeCheck aria-hidden="true" />
              Verify
            </ActionButton>
          )}
        </div>
      </div>
      <p className="mt-4 max-w-3xl whitespace-pre-line text-muted-foreground leading-relaxed">
        {pro.bio}
      </p>
      {pro.services.length > 0 ? (
        <ul aria-label={`${pro.displayName}’s services`} className="mt-4 divide-y border-t">
          {pro.services.map((service) => (
            <li
              key={service.title}
              className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"
            >
              <span>
                <span className="font-medium">{service.title}</span>
                <span className="ml-2 text-muted-foreground text-sm">{service.categoryName}</span>
              </span>
              <span className="text-sm tabular-nums">
                {service.pricingType === 'HOURLY'
                  ? `${formatInr(service.price)} per hour, at least ${formatDuration(service.minimumDurationMinutes ?? 0)}`
                  : `${formatInr(service.price)}, ${formatDuration(service.durationMinutes ?? 0)}`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 border-t pt-3 text-muted-foreground text-sm">
          No active services right now.
        </p>
      )}
    </article>
  )
}
