import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { ErrorState, PageLoading } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { FormAlert, SelectField, TextField } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { bookingKeys, useSavedAddress } from '@/features/booking/api'
import { type City, useCities } from '@/features/pro/api'
import { SettingsSection } from '@/features/settings/settings-section'
import { useUnsavedChanges } from '@/features/settings/unsaved-changes'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { saveAddress } from './api'
import { SAVED_ADDRESS_FIELDS, type SavedAddressValues, savedAddressSchema } from './schemas'

/** The customer's saved address, which booking starts from. */
export function AddressPage() {
  const address = useSavedAddress()
  const cities = useCities()
  const failed = [address, cities].filter((query) => query.isError && query.data === undefined)

  return (
    <SettingsSection title="Address">
      {address.data && cities.data ? (
        <AddressForm saved={address.data} cities={cities.data} />
      ) : failed.length > 0 ? (
        <ErrorState
          title="Your address couldn’t be loaded"
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void Promise.all(failed.map((query) => query.refetch()))}>
              Try again
            </Button>
          }
        />
      ) : (
        <PageLoading label="Loading your address" />
      )}
    </SettingsSection>
  )
}

interface AddressFormProps {
  saved: NonNullable<ReturnType<typeof useSavedAddress>['data']>
  cities: City[]
}

function valuesFrom(saved: AddressFormProps['saved'], cities: City[]): SavedAddressValues {
  return {
    line1: saved.line1 ?? '',
    line2: saved.line2 ?? '',
    // The address keeps the city's name; a city since retired has to be chosen again.
    citySlug: cities.find((city) => city.name === saved.city)?.slug ?? '',
    postalCode: saved.postalCode ?? '',
  }
}

function AddressForm({ saved, cities }: AddressFormProps) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SavedAddressValues>({
    resolver: zodResolver(savedAddressSchema),
    defaultValues: valuesFrom(saved, cities),
  })
  const unsaved = useUnsavedChanges(isDirty)

  async function onSubmit(values: SavedAddressValues) {
    setFormError(null)
    try {
      const { data, error } = await saveAddress({ ...values, line2: values.line2 || undefined })
      if (!data) {
        setFormError(applyProblem(error, SAVED_ADDRESS_FIELDS, setError))
        return
      }
      queryClient.setQueryData(bookingKeys.address(account.id), data)
      reset(valuesFrom(data, cities))
      toast.success('Address saved')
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
      <TextField
        id="address-line1"
        label="House or flat, and street"
        autoComplete="address-line1"
        error={errors.line1?.message}
        {...register('line1')}
      />
      <TextField
        id="address-line2"
        label="Area or landmark (optional)"
        autoComplete="address-line2"
        error={errors.line2?.message}
        {...register('line2')}
      />
      <SelectField
        id="address-city"
        label="City"
        autoComplete="address-level2"
        error={errors.citySlug?.message}
        {...register('citySlug')}
      >
        <option value="" disabled>
          Choose a city
        </option>
        {cities.map((city) => (
          <option key={city.slug} value={city.slug}>
            {city.name}
          </option>
        ))}
      </SelectField>
      <TextField
        id="address-pin"
        label="PIN code"
        autoComplete="postal-code"
        inputMode="numeric"
        maxLength={6}
        error={errors.postalCode?.message}
        {...register('postalCode')}
      />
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
