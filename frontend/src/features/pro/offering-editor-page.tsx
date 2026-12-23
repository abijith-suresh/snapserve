import { useQueryClient } from '@tanstack/react-query'
import { SearchX } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeading } from '@/components/layout/page'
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
      <div>
        <title>Service not found | SnapServe</title>
        <EmptyState
          titleAs="h1"
          icon={SearchX}
          title={offerings.isError ? 'Your services couldn’t be loaded' : 'There’s no such service'}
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
    <div>
      <title>{`${title} | SnapServe`}</title>
      <PageHeading title={title} back={{ to: '/settings/services', label: 'Services' }} />
      <div className="mt-8">{children}</div>
    </div>
  )
}
