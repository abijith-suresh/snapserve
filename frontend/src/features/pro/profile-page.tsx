import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { PhotoCard } from '@/features/account/photo-card'
import { FormAlert } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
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

/** Edit the profile and the cities served, after onboarding. */
export function ProfilePage() {
  const profile = useMyProfile()
  return (
    <QueryState query={profile} title="My profile">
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
    defaultValues: {
      ...basicsFrom(profile),
      cityIds: profile.cities.map((city) => city.id),
    },
  })
  const cityIds = watch('cityIds')

  async function onSubmit(values: ProfileValues) {
    setFormError(null)
    try {
      const { data, error } = await saveProfile(toProfileRequest(values, values.cityIds))
      if (!data) {
        refreshCatalog(error)
        setFormError(applyProblem(error, [...BASICS_FIELDS, 'cityIds'], setError))
        return
      }
      queryClient.setQueryData(proKeys.profile(account.id), data)
      // The header shows the account's name; keep it in step with the new one.
      updateSessionAccount({ displayName: data.displayName, phone: data.phone })
      reset({ ...basicsFrom(data), cityIds: data.cities.map((city) => city.id) })
      toast.success('Profile saved')
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-8 lg:py-14">
      <title>My profile | SnapServe</title>
      <h1 className="font-bold text-headline">My profile</h1>
      <p className="mt-3 text-lead text-muted-foreground">
        What customers read about you, and where you work.
      </p>
      {profile.publiclyVisible ? (
        <Link
          to={`/pros/${profile.id}`}
          className="mt-4 inline-flex items-center gap-1.5 rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          See your public page
          <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      ) : null}

      <div className="mt-8 grid gap-5">
        <PhotoCard account={account} bare />
        <Separator className="my-3" />
      </div>

      <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-5 grid gap-5">
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <BasicsFields
          idPrefix="profile"
          field={(name) => register(name)}
          errors={{
            displayName: errors.displayName?.message,
            headline: errors.headline?.message,
            bio: errors.bio?.message,
            phone: errors.phone?.message,
            yearsExperience: errors.yearsExperience?.message,
          }}
        />
        <Separator className="my-3" />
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
        <div className="mt-4 flex">
          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting || !isDirty}
            className="w-full sm:ml-auto sm:w-auto"
          >
            {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            {isSubmitting ? 'Saving…' : 'Save profile'}
          </Button>
        </div>
      </form>
    </div>
  )
}
