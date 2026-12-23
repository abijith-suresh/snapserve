import { useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { SettingsSection } from '@/features/settings/settings-section'
import { cn } from '@/lib/utils'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { isProblem } from '@/shared/api/client'
import {
  type Offering,
  proKeys,
  updateOffering,
  useMyOfferings,
  useRefreshCatalogOnRejection,
} from './api'
import { describePrice } from './format'
import { QueryState } from './query-state'

/** The pro's services: add, edit, and switch each on or off. */
export function ServicesPage() {
  const offerings = useMyOfferings()

  return (
    <QueryState query={offerings} title="Services" errorTitle="Your services couldn’t be loaded">
      {(data) => <ServicesList offerings={data} />}
    </QueryState>
  )
}

function ServicesList({ offerings }: { offerings: Offering[] }) {
  const allPaused = offerings.length > 0 && offerings.every((offering) => !offering.active)

  return (
    <SettingsSection
      title="Services"
      action={
        offerings.length > 0 ? (
          <Button asChild>
            <Link to="/settings/services/new">
              <Plus aria-hidden="true" />
              Add a service
            </Link>
          </Button>
        ) : null
      }
    >
      {allPaused ? (
        <p
          role="status"
          className="mb-6 rounded-lg bg-signal-soft px-4 py-3 text-signal-foreground text-sm"
        >
          Every service is paused. Customers can’t book you until you turn one on.
        </p>
      ) : null}

      {offerings.length === 0 ? (
        <EmptyState
          title="No services yet"
          description={<p>Add what you do, at a fixed price or an hourly rate.</p>}
          actions={
            <Button asChild>
              <Link to="/settings/services/new">Add a service</Link>
            </Button>
          }
        />
      ) : (
        <ul className="divide-y border-y">
          {offerings.map((offering) => (
            <ServiceRow key={offering.id} offering={offering} />
          ))}
        </ul>
      )}
    </SettingsSection>
  )
}

function ServiceRow({ offering }: { offering: Offering }) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const refreshCatalog = useRefreshCatalogOnRejection()
  const price = describePrice(offering)
  const titleId = `service-${offering.id}`

  async function setActive(active: boolean) {
    setBusy(true)
    try {
      const { data, error } = await updateOffering(offering.id, { active })
      if (data) {
        queryClient.setQueryData<Offering[]>(proKeys.offerings(account.id), (current) =>
          current?.map((item) => (item.id === data.id ? data : item))
        )
        await queryClient.invalidateQueries({ queryKey: proKeys.profile(account.id) })
        toast.success(active ? `“${data.title}” is on.` : `“${data.title}” is paused.`)
      } else {
        refreshCatalog(error)
        toast.error(
          isProblem(error)
            ? (Object.values(error.fieldErrors ?? {})[0] ?? error.detail)
            : 'Something went wrong on our side. Try again in a moment.'
        )
      }
    } catch {
      toast.error('SnapServe couldn’t be reached. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li aria-labelledby={titleId} className="flex items-center gap-3 py-3 sm:gap-5">
      <div className="min-w-0 flex-1">
        <h2
          id={titleId}
          className={cn(
            'break-words font-semibold leading-snug',
            !offering.active && 'text-muted-foreground'
          )}
        >
          {offering.title}
        </h2>
        <p className="mt-0.5 text-muted-foreground text-sm">
          <span className="tabular-nums">{price.amount}</span> {price.unit}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={offering.active}
        aria-label="Bookable"
        aria-describedby={titleId}
        // Not `disabled`, which would drop keyboard focus while the change is on its way.
        aria-disabled={busy}
        onClick={() => (busy ? undefined : void setActive(!offering.active))}
        className="grid size-11 shrink-0 place-items-center rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className={cn(
            'relative h-6 w-11 rounded-full border transition-colors',
            offering.active ? 'border-primary bg-primary' : 'border-input bg-muted'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 left-0.5 size-4.5 rounded-full bg-background shadow-sm transition-transform',
              offering.active && 'translate-x-5'
            )}
          />
        </span>
      </button>
      <Button asChild variant="ghost" size="icon" className="size-11 shrink-0">
        <Link
          to={`/settings/services/${offering.id}`}
          aria-label="Edit"
          aria-describedby={titleId}
          title="Edit"
        >
          <Pencil aria-hidden="true" />
        </Link>
      </Button>
    </li>
  )
}
