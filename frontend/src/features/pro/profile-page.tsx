import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PhotoField } from '@/features/account/photo-field'
import { FormAlert } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { SettingsSection } from '@/features/settings/settings-section'
import { useUnsavedChanges } from '@/features/settings/unsaved-changes'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { updateSessionAccount } from '@/shared/api/session'
import {
  type ProviderProfile,
  proKeys,
  saveProfile,
  useCities,
  useMyProfile,
  useRefreshCatalogOnRejection,
} from './api'
import { BasicsFields, CityPicker } from './profile-fields'
import { QueryState } from './query-state'
import {
  BASICS_FIELDS,
  basicsFrom,
  type ProfileValues,
  profileSchema,
  toProfileRequest,
} from './schemas'

const PROFILE_FIELDS = [...BASICS_FIELDS.filter((field) => field !== 'phone'), 'cityIds' as const]

/** What customers read about the pro and the cities they work in, after onboarding. */
export function ProfilePage() {
  const profile = useMyProfile()
  return (
    <QueryState query={profile} title="Profile">
      {(data) => <ProfileForm profile={data} />}
    </QueryState>
  )
}

function ProfileForm({ profile }: { profile: ProviderProfile }) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const cities = useCities()
  const refreshCatalog = useRefreshCatalogOnRejection()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: valuesFrom(profile),
  })
  const cityIds = watch('cityIds')
  const unsaved = useUnsavedChanges(isDirty)

  async function onSubmit(values: ProfileValues) {
    setFormError(null)
    try {
      const phone = account.phone ?? profile.phone ?? ''
      const { data, error } = await saveProfile(
        toProfileRequest({ ...values, phone }, values.cityIds)
      )
      if (!data) {
        refreshCatalog(error)
        setFormError(applyProblem(error, PROFILE_FIELDS, setError))
        return
      }
      queryClient.setQueryData(proKeys.profile(account.id), data)
      // The header shows the account's name; keep it in step with the new one.
      updateSessionAccount({ displayName: data.displayName, phone: data.phone })
      reset(valuesFrom(data))
      toast.success('Profile saved')
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <SettingsSection
      title="Profile"
      action={
        profile.publiclyVisible ? (
          <Link
            to={`/pros/${profile.id}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            See your public page
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null
      }
    >
      {unsaved.dialog}
      <div className="grid gap-10">
        <PhotoField account={account} />
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <BasicsFields
            split
            idPrefix="profile"
            field={(name) => register(name as keyof ProfileValues)}
            errors={{
              displayName: errors.displayName?.message,
              headline: errors.headline?.message,
              bio: errors.bio?.message,
              yearsExperience: errors.yearsExperience?.message,
            }}
          />
          <CityPicker
            id="profile-cities"
            cities={cities.data}
            current={profile.cities}
            value={cityIds}
            onChange={(ids) =>
              setValue('cityIds', ids, {
                shouldDirty: true,
                shouldValidate: errors.cityIds !== undefined,
              })
            }
            error={errors.cityIds?.message}
          />
          <Button
            type="submit"
            disabled={isSubmitting || !isDirty}
            className="w-full sm:w-auto sm:justify-self-start"
          >
            {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            {isSubmitting ? 'Saving…' : 'Save changes'}
          </Button>
        </form>
      </div>
    </SettingsSection>
  )
}

function valuesFrom(profile: ProviderProfile): ProfileValues {
  const { phone: _phone, ...basics } = basicsFrom(profile)
  return { ...basics, cityIds: profile.cities.map((city) => city.id) }
}
