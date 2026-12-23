import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { FormAlert, TextField } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { type ProviderProfile, proKeys } from '@/features/pro/api'
import { SettingsSection } from '@/features/settings/settings-section'
import { useUnsavedChanges } from '@/features/settings/unsaved-changes'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { type Account, updateSessionAccount } from '@/shared/api/session'
import { updateMe } from './api'
import { PhotoField } from './photo-field'
import { DETAILS_FIELDS, type DetailsValues, detailsSchema } from './schemas'

/**
 * How to reach the person and how they log in. A pro's photo and name are what customers read, so
 * they live on the profile with the rest of it.
 */
export function DetailsPage() {
  const account = useSignedInAccount()

  return (
    <SettingsSection title="Details">
      <div className="grid gap-10">
        {account.role === 'PROVIDER' ? null : <PhotoField account={account} />}
        <DetailsForm account={account} />
      </div>
    </SettingsSection>
  )
}

function DetailsForm({ account }: { account: Account }) {
  const queryClient = useQueryClient()
  const isPro = account.role === 'PROVIDER'
  const schema = useMemo(() => detailsSchema({ phoneRequired: isPro }), [isPro])
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<DetailsValues>({
    resolver: zodResolver(schema),
    defaultValues: { displayName: account.displayName, phone: account.phone ?? '' },
  })

  const unsaved = useUnsavedChanges(isDirty)

  async function onSubmit(values: DetailsValues) {
    setFormError(null)
    try {
      const { data, error } = await updateMe({
        displayName: values.displayName.trim(),
        phone: values.phone.trim() || null,
      })
      if (!data) {
        setFormError(applyProblem(error, DETAILS_FIELDS, setError))
        return
      }
      updateSessionAccount({ displayName: data.displayName, phone: data.phone ?? undefined })
      if (isPro) {
        // The profile form starts from this cache, so it has the new number before it reloads.
        queryClient.setQueryData<ProviderProfile>(
          proKeys.profile(account.id),
          (profile) => profile && { ...profile, phone: data.phone ?? undefined }
        )
        void queryClient.invalidateQueries({ queryKey: proKeys.profile(account.id) })
      }
      reset({ displayName: data.displayName, phone: data.phone ?? '' })
      toast.success('Details saved')
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSubmit)}
      className="grid @lg:grid-cols-2 gap-x-6 gap-y-5"
    >
      {unsaved.dialog}
      {formError ? (
        <div className="@lg:col-span-2">
          <FormAlert>{formError}</FormAlert>
        </div>
      ) : null}
      {isPro ? null : (
        <TextField
          id="account-name"
          label="Name"
          autoComplete="name"
          error={errors.displayName?.message}
          {...register('displayName')}
        />
      )}
      <TextField
        id="account-phone"
        label="Phone"
        type="tel"
        autoComplete="tel"
        inputMode="tel"
        hint={
          isPro
            ? 'Customers see it once you accept their booking.'
            : 'Optional. A pro sees it once they accept your booking.'
        }
        error={errors.phone?.message}
        {...register('phone')}
      />
      <div className="grid content-start gap-2">
        <p className="font-medium text-sm leading-none">Email</p>
        <div className="grid gap-1.5">
          <p className="flex min-h-11 items-center break-all">{account.email}</p>
          <p className="text-muted-foreground text-sm">
            You log in with this. It can’t be changed.
          </p>
        </div>
      </div>
      <Button
        type="submit"
        disabled={isSubmitting || !isDirty}
        className="@lg:col-span-2 w-full sm:w-auto sm:justify-self-start"
      >
        {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
        {isSubmitting ? 'Saving…' : 'Save changes'}
      </Button>
    </form>
  )
}
