import { useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Pause, Pencil, Play, Plus, ReceiptText } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { categoryIcon } from '@/features/catalog/categories'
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

/** The pro's services: add, edit, pause and resume. */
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
    <div className="mx-auto w-full max-w-4xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Services | SnapServe</title>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div className="max-w-xl">
          <h1 className="font-bold text-headline">Services</h1>
          <p className="mt-3 text-lead text-muted-foreground">
            What customers can book you for. Paused services stay here but are hidden from
            customers.
          </p>
        </div>
        {offerings.length > 0 ? (
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link to="/pro/services/new">
              <Plus aria-hidden="true" />
              Add a service
            </Link>
          </Button>
        ) : null}
      </div>

      {allPaused ? (
        <p
          role="status"
          className="mt-8 flex items-start gap-3 rounded-lg bg-signal-soft px-4 py-3 text-signal-foreground text-sm"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Every service is paused, so customers can’t find you. Resume one to be listed again.
        </p>
      ) : null}

      {offerings.length === 0 ? (
        <EmptyState
          className="mt-10"
          icon={ReceiptText}
          title="No services yet"
          description={<p>Add what you do, at a fixed price or an hourly rate.</p>}
          actions={
            <Button asChild size="lg">
              <Link to="/pro/services/new">Add a service</Link>
            </Button>
          }
        />
      ) : (
        <ul className="mt-8 grid gap-4">
          {offerings.map((offering) => (
            <ServiceRow key={offering.id} offering={offering} />
          ))}
        </ul>
      )}
    </div>
  )
}

function ServiceRow({ offering }: { offering: Offering }) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const refreshCatalog = useRefreshCatalogOnRejection()
  const Icon = categoryIcon(offering.category.slug)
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
        toast.success(
          active
            ? `Resumed “${data.title}”. Customers can book it again.`
            : `Paused “${data.title}”. Customers can’t book it for now.`
        )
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
    <li
      aria-labelledby={titleId}
      className={cn(
        'grid gap-4 rounded-2xl border bg-card p-5 shadow-xs sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:p-6',
        !offering.active && 'bg-card/60 shadow-none'
      )}
    >
      <div className="flex min-w-0 gap-4">
        <span
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-xl',
            offering.active ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground'
          )}
        >
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 id={titleId} className="break-words font-semibold text-lg leading-snug">
              {offering.title}
            </h2>
            {offering.active ? null : <Badge variant="secondary">Paused</Badge>}
          </div>
          <p className="mt-0.5 text-muted-foreground text-sm">{offering.category.name}</p>
          <p className="mt-3">
            <span className="font-semibold tabular-nums">{price.amount}</span>{' '}
            <span className="text-muted-foreground">{price.unit}</span>
          </p>
          {price.detail ? <p className="text-muted-foreground text-sm">{price.detail}</p> : null}
        </div>
      </div>
      <div className="flex gap-2 sm:flex-col sm:items-stretch lg:flex-row">
        <Button asChild variant="outline" className="flex-1 sm:flex-none">
          <Link to={`/pro/services/${offering.id}`} aria-describedby={titleId}>
            <Pencil aria-hidden="true" />
            Edit
          </Link>
        </Button>
        <Button
          variant="ghost"
          className="flex-1 sm:flex-none"
          disabled={busy}
          aria-describedby={titleId}
          onClick={() => void setActive(!offering.active)}
        >
          {offering.active ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {offering.active ? 'Pause' : 'Resume'}
        </Button>
      </div>
    </li>
  )
}
