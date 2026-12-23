import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, SearchX } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { EmptyState, PageLoading } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { createOffering, type Offering, updateOffering, useMyOfferings } from './api'
import { OfferingForm } from './offering-form'
import { EMPTY_OFFERING, offeringValuesFrom } from './schemas'

/** Add a service (`/settings/services/new`) or edit one (`/settings/services/:offeringId`). */
export function OfferingEditorPage() {
  const { offeringId } = useParams()

  return offeringId ? <EditOffering offeringId={offeringId} /> : <NewOffering />
}

function NewOffering() {
  const done = useDone()
  return (
    <EditorLayout title="Add a service">
      <OfferingForm
        idPrefix="new-offering"
        defaultValues={EMPTY_OFFERING}
        save={(body) => createOffering(body)}
        onSaved={(offering) => done(`Added “${offering.title}”.`)}
        submitLabel="Add service"
        submittingLabel="Adding…"
        secondaryAction={<CancelLink />}
        guarded
      />
    </EditorLayout>
  )
}

function EditOffering({ offeringId }: { offeringId: string }) {
  const offerings = useMyOfferings()
  const done = useDone()

  if (offerings.isPending) return <PageLoading label="Loading the service" />
  const offering = offerings.data?.find((item) => item.id === offeringId)
  if (!offering) {
    return (
      <div className="w-full max-w-2xl">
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
              <Link to="/settings/services">Back to services</Link>
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <EditorLayout title="Edit service">
      <OfferingForm
        idPrefix="edit-offering"
        defaultValues={offeringValuesFrom(offering)}
        currentCategory={offering.category}
        save={(body) => updateOffering(offering.id, body)}
        onSaved={(saved: Offering) => done(`Saved changes to “${saved.title}”.`)}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        secondaryAction={<CancelLink />}
        guarded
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
    navigate('/settings/services')
  }
}

function CancelLink() {
  return (
    <Button asChild variant="ghost">
      <Link to="/settings/services">Cancel</Link>
    </Button>
  )
}

function EditorLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-2xl">
      <title>{`${title} | SnapServe`}</title>
      <Link
        to="/settings/services"
        className="-mt-3 mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Services
      </Link>
      <h1 className="font-bold text-headline">{title}</h1>
      <div className="mt-8">{children}</div>
    </div>
  )
}
