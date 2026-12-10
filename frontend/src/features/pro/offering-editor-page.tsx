import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, SearchX } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { EmptyState, PageLoading } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import {
  createOffering,
  type Offering,
  type ProviderProfile,
  updateOffering,
  useMyOfferings,
  useMyProfile,
} from './api'
import { OfferingForm } from './offering-form'
import { QueryState } from './query-state'
import { EMPTY_OFFERING, offeringValuesFrom } from './schemas'

/** Add a service (`/pro/services/new`) or edit one (`/pro/services/:offeringId`). */
export function OfferingEditorPage() {
  const { offeringId } = useParams()
  const profile = useMyProfile()

  return (
    <QueryState query={profile} title={offeringId ? 'Edit service' : 'Add a service'}>
      {(data) =>
        offeringId ? (
          <EditOffering profile={data} offeringId={offeringId} />
        ) : (
          <NewOffering profile={data} />
        )
      }
    </QueryState>
  )
}

function NewOffering({ profile }: { profile: ProviderProfile }) {
  const done = useDone()
  return (
    <EditorLayout title="Add a service" lead="Customers see it as soon as you save it.">
      <OfferingForm
        idPrefix="new-offering"
        defaultValues={EMPTY_OFFERING}
        save={(body) => createOffering(body)}
        onSaved={(offering) => done(`Added “${offering.title}”.`)}
        submitLabel="Add service"
        submittingLabel="Adding…"
        secondaryAction={<CancelLink />}
        proName={profile.displayName}
        cityNames={profile.cities.map((city) => city.name)}
      />
    </EditorLayout>
  )
}

function EditOffering({ profile, offeringId }: { profile: ProviderProfile; offeringId: string }) {
  const offerings = useMyOfferings()
  const done = useDone()

  if (offerings.isPending) return <PageLoading label="Loading the service" />
  const offering = offerings.data?.find((item) => item.id === offeringId)
  if (!offering) {
    return (
      <div className="mx-auto w-full max-w-2xl px-5 py-16 sm:px-8">
        <title>Service not found | SnapServe</title>
        <EmptyState
          titleAs="h1"
          icon={SearchX}
          title={offerings.isError ? 'Your services couldn’t be loaded' : 'There’s no such service'}
          description={
            <p>
              {offerings.isError
                ? 'Check your connection and try again.'
                : 'It may have been a link to another pro’s service.'}
            </p>
          }
          actions={
            <Button asChild>
              <Link to="/pro/services">Back to services</Link>
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <EditorLayout
      title="Edit service"
      lead="Changes apply to new bookings only. Bookings already made keep the price and details they were made with."
    >
      <OfferingForm
        idPrefix="edit-offering"
        defaultValues={offeringValuesFrom(offering)}
        currentCategory={offering.category}
        save={(body) => updateOffering(offering.id, body)}
        onSaved={(saved: Offering) => done(`Saved changes to “${saved.title}”.`)}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        secondaryAction={<CancelLink />}
        proName={profile.displayName}
        cityNames={profile.cities.map((city) => city.name)}
      />
    </EditorLayout>
  )
}

/** After saving: refresh what changed, confirm, and go back to the list. */
function useDone() {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: ['pro', account.id] })
    toast.success(message)
    navigate('/pro/services')
  }
}

function CancelLink() {
  return (
    <Button asChild variant="ghost" size="lg">
      <Link to="/pro/services">Cancel</Link>
    </Button>
  )
}

function EditorLayout({
  title,
  lead,
  children,
}: {
  title: string
  lead: string
  children: ReactNode
}) {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 lg:py-14">
      <title>{`${title} | SnapServe`}</title>
      <Link
        to="/pro/services"
        className="inline-flex items-center gap-1.5 rounded-sm font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Services
      </Link>
      <h1 className="mt-4 font-bold text-headline">{title}</h1>
      <p className="mt-3 max-w-2xl text-lead text-muted-foreground">{lead}</p>
      <div className="mt-8">{children}</div>
    </div>
  )
}
