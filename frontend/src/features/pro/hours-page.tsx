import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { SettingsSection } from '@/features/settings/settings-section'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { proKeys, saveWorkingHours, useMyWorkingHours, type WorkingHours } from './api'
import { weekFrom } from './hours'
import { HoursEditor } from './hours-editor'
import { QueryState } from './query-state'

/** The pro's weekly working hours, after onboarding. */
export function HoursPage() {
  const hours = useMyWorkingHours()
  return (
    <QueryState
      query={hours}
      title="Working hours"
      errorTitle="Your working hours couldn’t be loaded"
    >
      {(data) => <HoursForm hours={data} />}
    </QueryState>
  )
}

function HoursForm({ hours }: { hours: WorkingHours }) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()

  return (
    <SettingsSection title="Working hours" wide>
      <HoursEditor
        idPrefix="hours"
        initial={weekFrom(hours)}
        save={saveWorkingHours}
        onSaved={(saved) => {
          queryClient.setQueryData(proKeys.hours(account.id), saved)
          toast.success('Working hours saved')
        }}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        inSettings
      />
    </SettingsSection>
  )
}
