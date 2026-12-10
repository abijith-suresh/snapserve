import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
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
    <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Working hours | SnapServe</title>
      <h1 className="font-bold text-headline">Working hours</h1>
      <p className="mt-3 text-lead text-muted-foreground">
        Customers can only book you inside these hours. Add a second range for a break in the day.
      </p>
      <div className="mt-8">
        <HoursEditor
          idPrefix="hours"
          initial={weekFrom(hours)}
          timeZone={hours.timeZone}
          save={saveWorkingHours}
          onSaved={(saved) => {
            queryClient.setQueryData(proKeys.hours(account.id), saved)
            toast.success('Working hours saved')
          }}
          submitLabel="Save hours"
          submittingLabel="Saving…"
          requireChanges
        />
      </div>
    </div>
  )
}
