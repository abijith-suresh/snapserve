import { Search, Users } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { UserAvatar } from '@/components/user-avatar'
import { ROLE_LABEL } from '@/features/auth/homes'
import { Pagination } from '@/features/discovery/pagination'
import { type AccountFilters, type AdminAccount, suspension, useAdminAccounts } from './api'
import { day } from './format'
import {
  type Confirmation,
  ConfirmDialog,
  FilterLinks,
  ListState,
  PageHeading,
  useFilterHref,
  usePageNumber,
} from './parts'
import { PastTheEnd } from './pros-page'

const ROLES = [
  { label: 'Everyone', value: null },
  { label: 'Customers', value: 'CUSTOMER' },
  { label: 'Pros', value: 'PROVIDER' },
  { label: 'Admins', value: 'ADMIN' },
] as const

const STATUSES = [
  { label: 'Any status', value: null },
  { label: 'Active', value: 'ACTIVE' },
  { label: 'Suspended', value: 'SUSPENDED' },
] as const

export function PeoplePage() {
  const [params] = useSearchParams()
  const filters: AccountFilters = {
    q: params.get('q')?.slice(0, 100) || undefined,
    role: ROLES.find((item) => item.value === params.get('role'))?.value ?? undefined,
    status: STATUSES.find((item) => item.value === params.get('status'))?.value ?? undefined,
  }
  const page = usePageNumber()
  const accounts = useAdminAccounts(filters, page)
  const href = useFilterHref()
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)

  const askSuspend = (account: AdminAccount) =>
    setConfirmation({
      title: `Suspend ${account.displayName}?`,
      description: <SuspensionEffects account={account} />,
      confirm: 'Suspend account',
      sending: 'Suspending…',
      done: `${account.displayName} is suspended.`,
      run: () => suspension(account.id, true),
    })

  const askReinstate = (account: AdminAccount) =>
    setConfirmation({
      title: `Reinstate ${account.displayName}?`,
      description: (
        <>
          <Email of={account} />
          <p>
            They can log in again{account.role === 'PROVIDER' ? ', and their page is back' : ''}.
            Their bookings are as they were left.
          </p>
        </>
      ),
      confirm: 'Reinstate account',
      sending: 'Reinstating…',
      done: `${account.displayName} is reinstated.`,
      harmless: true,
      run: () => suspension(account.id, false),
    })

  return (
    <>
      <PageHeading title="People" lead="Every account. Suspend one to stop abuse." />
      <SearchForm key={filters.q ?? ''} initial={filters.q ?? ''} />
      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        <FilterLinks
          label="Role"
          options={ROLES.map((item) => ({
            label: item.label,
            to: href({ role: item.value }),
            active: (filters.role ?? null) === item.value,
          }))}
        />
        <FilterLinks
          label="Status"
          options={STATUSES.map((item) => ({
            label: item.label,
            to: href({ status: item.value }),
            active: (filters.status ?? null) === item.value,
          }))}
        />
      </div>

      <div className="mt-6">
        <ListState query={accounts} label="accounts">
          {(data) =>
            data.items.length === 0 ? (
              data.totalItems > 0 ? (
                <PastTheEnd to={href({})} />
              ) : (
                <EmptyState
                  icon={Users}
                  title="Nobody matches"
                  description={<p>Try another name or email, or loosen the filters.</p>}
                />
              )
            ) : (
              <>
                <p aria-live="polite" className="mb-3 font-semibold tabular-nums">
                  {data.totalItems.toLocaleString('en-IN')}{' '}
                  {data.totalItems === 1 ? 'account' : 'accounts'}
                </p>
                <ul className="divide-y rounded-xl border bg-card">
                  {data.items.map((account) => (
                    <li key={account.id}>
                      <AccountRow
                        account={account}
                        onSuspend={() => askSuspend(account)}
                        onReinstate={() => askReinstate(account)}
                      />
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

/** Exactly what suspending does, including what it leaves alone. */
function SuspensionEffects({ account }: { account: AdminAccount }) {
  const pro = account.role === 'PROVIDER'
  return (
    <>
      <Email of={account} />
      <p>
        They are signed out and can’t log in until you reinstate them. A screen they already have
        open may keep working for up to 15 minutes.
      </p>
      {pro ? <p>Their page leaves search and nobody can book them.</p> : null}
      <p>
        Their bookings stay as they are, so nothing is lost. The {pro ? 'customers' : 'pros'} on
        them can still cancel or respond.
      </p>
    </>
  )
}

/** Names repeat; the address says which person this is. */
function Email({ of }: { of: AdminAccount }) {
  return <p className="break-words font-semibold text-foreground">{of.email}</p>
}

function SearchForm({ initial }: { initial: string }) {
  const [draft, setDraft] = useState(initial)
  const navigate = useNavigate()
  const href = useFilterHref()

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    navigate(href({ q: draft.trim() || null }))
  }

  return (
    <form role="search" aria-label="Accounts" onSubmit={onSubmit} className="mt-6 flex gap-2">
      <Input
        type="search"
        aria-label="Search by name or email"
        placeholder="Search by name or email"
        maxLength={100}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className="h-11 sm:max-w-sm"
      />
      <Button type="submit" className="h-11">
        <Search aria-hidden="true" />
        Search
      </Button>
    </form>
  )
}

function AccountRow({
  account,
  onSuspend,
  onReinstate,
}: {
  account: AdminAccount
  onSuspend: () => void
  onReinstate: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
      <UserAvatar name={account.displayName} photoUrl={account.photoUrl} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {account.displayName}
          <Badge variant="outline">{ROLE_LABEL[account.role]}</Badge>
          {account.suspendedAt ? <Badge variant="destructive">Suspended</Badge> : null}
        </p>
        <p className="break-words text-muted-foreground text-sm">{account.email}</p>
        <p className="text-muted-foreground text-sm">
          {account.suspendedAt
            ? `Suspended ${day(account.suspendedAt)}`
            : `Joined ${day(account.createdAt)}`}
        </p>
      </div>
      <div className="flex w-full justify-end sm:w-auto">
        {account.role === 'ADMIN' ? (
          <p className="text-muted-foreground text-sm">Admins can’t be suspended</p>
        ) : account.suspendedAt ? (
          <Button
            variant="outline"
            aria-label={`Reinstate ${account.displayName}`}
            onClick={onReinstate}
          >
            Reinstate
          </Button>
        ) : (
          <Button
            variant="outline"
            aria-label={`Suspend ${account.displayName}`}
            onClick={onSuspend}
          >
            Suspend
          </Button>
        )}
      </div>
    </div>
  )
}
