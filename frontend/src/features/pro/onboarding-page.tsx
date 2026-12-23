import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type Path, useForm } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageLoading } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { FormAlert } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { isProblem } from '@/shared/api/client'
import { updateSessionAccount } from '@/shared/api/session'
import {
  type City,
  createOffering,
  type ProviderProfile,
  proKeys,
  saveProfile,
  saveWorkingHours,
  useCities,
  useMyProfile,
  useMyWorkingHours,
  useRefreshCatalogOnRejection,
} from './api'
import { defaultWeek, weekFrom } from './hours'
import { HoursEditor } from './hours-editor'
import { OfferingForm } from './offering-form'
import { BasicsFields, CityPicker } from './profile-fields'
import { QueryState } from './query-state'
import {
  BASICS_FIELDS,
  type BasicsValues,
  basicsFrom,
  basicsSchema,
  type CitiesValues,
  citiesSchema,
  EMPTY_OFFERING,
  toProfileRequest,
} from './schemas'
import { SetupProgress } from './setup-progress'

const STEPS = ['Your profile', 'Where you work', 'Your hours', 'Your first service']

const STEP_COPY = [
  {
    title: 'Tell customers who you are',
    lead: 'This is the top of your profile. You can change it any time.',
  },
  {
    title: 'Where do you work?',
    lead: 'Customers in these cities can find you and book you.',
  },
  {
    title: 'When do you work?',
    lead: 'Customers can only book you inside these hours. We’ve suggested a normal week; change anything.',
  },
  {
    title: 'Add your first service',
    lead: 'One is enough to start. You can add more, and change prices, later.',
  },
]

type BasicsErrors = Partial<Record<keyof BasicsValues, string>>

/**
 * Guided set-up for a new pro: profile basics, cities, then a first service. Required fields
 * can't be skipped; the profile is saved once both of its steps are filled in, and it goes to an
 * admin for approval when the first service is saved. A pro who already finished goes to the dashboard.
 */
export function OnboardingPage() {
  const profile = useMyProfile()

  return (
    <QueryState query={profile} title="Set up your profile">
      {(data) =>
        data.onboarding.complete ? (
          <Navigate to="/pro/dashboard" replace />
        ) : (
          <Resume profile={data} />
        )
      }
    </QueryState>
  )
}

/**
 * Where to start. Judged once, when the page opens: saving the profile mid-flow also makes it
 * complete, and must not restart the flow. A pro who saved their profile on an earlier visit may
 * have saved hours too, which decides where they resume.
 */
function Resume({ profile }: { profile: ProviderProfile }) {
  const [resuming] = useState(profile.onboarding.profileComplete)
  return resuming ? (
    <ResumeFlow profile={profile} />
  ) : (
    <OnboardingFlow profile={profile} hasHours={false} />
  )
}

function ResumeFlow({ profile }: { profile: ProviderProfile }) {
  const hours = useMyWorkingHours()
  // Decided once, from the first answer. If the hours can't be loaded, resume at the hours step:
  // it asks again, so nothing is lost. Later refetches must not move the pro to another step.
  const hasHours = useRef<boolean | null>(null)
  if (hasHours.current === null && (hours.data !== undefined || hours.isError)) {
    hasHours.current = (hours.data?.intervals.length ?? 0) > 0
  }
  if (hasHours.current === null) return <PageLoading label="Loading set-up" />
  return <OnboardingFlow profile={profile} hasHours={hasHours.current} />
}

function OnboardingFlow({ profile, hasHours }: { profile: ProviderProfile; hasHours: boolean }) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const cities = useCities()
  // A pro who left after saving their profile picks up at their hours, or at their first
  // service if those are saved too.
  const [step, setStep] = useState(profile.onboarding.profileComplete ? (hasHours ? 3 : 2) : 0)
  const [basics, setBasics] = useState<BasicsValues>(() => basicsFrom(profile))
  const [cityIds, setCityIds] = useState<string[]>(() => profile.cities.map((city) => city.id))
  const [basicsErrors, setBasicsErrors] = useState<BasicsErrors>({})
  const headingRef = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)

  // Each step is a new screen: move focus to its heading so it is announced.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    headingRef.current?.focus()
    window.scrollTo({ top: 0 })
  }, [step])

  const copy = STEP_COPY[step] ?? STEP_COPY[0]
  const cityNames = namesOf(cities.data, cityIds)

  return (
    <div
      className={
        step === 3
          ? 'mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 lg:py-14'
          : 'mx-auto w-full max-w-2xl px-5 py-10 sm:px-8 lg:py-14'
      }
    >
      <title>{`${STEPS[step]}: set up | SnapServe`}</title>
      <div className="max-w-2xl">
        <SetupProgress steps={STEPS} current={step} />
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="mt-8 font-bold text-headline outline-none sm:mt-10"
        >
          {copy?.title}
        </h1>
        <p className="mt-3 text-lead text-muted-foreground">{copy?.lead}</p>
      </div>

      <div className="mt-8">
        {step === 0 ? (
          <BasicsStep
            defaultValues={basics}
            serverErrors={basicsErrors}
            onContinue={(values) => {
              setBasics(values)
              setBasicsErrors({})
              setStep(1)
            }}
          />
        ) : null}
        {step === 1 ? (
          <CitiesStep
            cities={cities.data}
            current={profile.cities}
            citiesFailed={cities.isError && !cities.data}
            defaultValue={cityIds}
            basics={basics}
            onBack={(ids) => {
              setCityIds(ids)
              setStep(0)
            }}
            onBasicsRejected={(ids, errors) => {
              setCityIds(ids)
              setBasicsErrors(errors)
              setStep(0)
            }}
            onSaved={(saved) => {
              queryClient.setQueryData(proKeys.profile(account.id), saved)
              updateSessionAccount({ displayName: saved.displayName })
              setCityIds(saved.cities.map((city) => city.id))
              setStep(2)
            }}
          />
        ) : null}
        {step === 2 ? <HoursStep onBack={() => setStep(1)} onSaved={() => setStep(3)} /> : null}
        {step === 3 ? (
          <OfferingForm
            idPrefix="onboarding-offering"
            defaultValues={EMPTY_OFFERING}
            save={(body) => createOffering(body)}
            onSaved={async () => {
              await queryClient.invalidateQueries({ queryKey: ['pro', account.id] })
              toast.success('Sent for review. We’ll tell you once you’re approved.')
              navigate('/pro/dashboard', { replace: true })
            }}
            submitLabel="Save and finish"
            submittingLabel="Saving…"
            secondaryAction={
              <Button type="button" variant="ghost" size="lg" onClick={() => setStep(2)}>
                <ArrowLeft aria-hidden="true" />
                Back
              </Button>
            }
            proName={basics.displayName.trim() || account.displayName}
            cityNames={cityNames}
          />
        ) : null}
      </div>
    </div>
  )
}

function HoursStep({ onBack, onSaved }: { onBack: () => void; onSaved: () => void }) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  const hours = useMyWorkingHours()

  return (
    <QueryState query={hours} title="Your hours" errorTitle="Your hours couldn’t be loaded">
      {(data) => (
        <HoursEditor
          idPrefix="onboarding-hours"
          // Suggest a normal week until the pro has saved their own.
          initial={data.intervals.length > 0 ? weekFrom(data) : defaultWeek()}
          timeZone={data.timeZone}
          save={saveWorkingHours}
          onSaved={(saved) => {
            queryClient.setQueryData(proKeys.hours(account.id), saved)
            onSaved()
          }}
          submitLabel="Save and continue"
          submittingLabel="Saving…"
          secondaryAction={
            <Button type="button" variant="ghost" size="lg" onClick={onBack}>
              <ArrowLeft aria-hidden="true" />
              Back
            </Button>
          }
        />
      )}
    </QueryState>
  )
}

function BasicsStep({
  defaultValues,
  serverErrors,
  onContinue,
}: {
  defaultValues: BasicsValues
  serverErrors: BasicsErrors
  onContinue: (values: BasicsValues) => void
}) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<BasicsValues>({ resolver: zodResolver(basicsSchema), defaultValues })

  // The API turned these down when the profile was saved on the next step.
  useEffect(() => {
    let first = true
    for (const [field, message] of Object.entries(serverErrors)) {
      if (!message) continue
      setError(field as keyof BasicsValues, { type: 'server', message }, { shouldFocus: first })
      first = false
    }
  }, [serverErrors, setError])

  return (
    <form noValidate onSubmit={handleSubmit(onContinue)} className="grid gap-5">
      <BasicsFields
        idPrefix="onboarding"
        field={(name) => register(name)}
        errors={{
          displayName: errors.displayName?.message,
          headline: errors.headline?.message,
          bio: errors.bio?.message,
          phone: errors.phone?.message,
          yearsExperience: errors.yearsExperience?.message,
        }}
      />
      <div className="mt-3 flex">
        <Button type="submit" size="lg" className="w-full sm:ml-auto sm:w-auto">
          Continue
        </Button>
      </div>
    </form>
  )
}

function CitiesStep({
  cities,
  current,
  citiesFailed,
  defaultValue,
  basics,
  onBack,
  onBasicsRejected,
  onSaved,
}: {
  cities: City[] | undefined
  current: City[]
  citiesFailed: boolean
  defaultValue: string[]
  basics: BasicsValues
  onBack: (cityIds: string[]) => void
  onBasicsRejected: (cityIds: string[], errors: BasicsErrors) => void
  onSaved: (profile: ProviderProfile) => void
}) {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    handleSubmit,
    setError,
    setValue,
    getValues,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CitiesValues>({
    resolver: zodResolver(citiesSchema),
    defaultValues: { cityIds: defaultValue },
  })
  const cityIds = watch('cityIds')

  const refreshCatalog = useRefreshCatalogOnRejection()

  async function onSubmit(values: CitiesValues) {
    setFormError(null)
    try {
      const { data, error } = await saveProfile(toProfileRequest(basics, values.cityIds))
      if (data) return onSaved(data)
      refreshCatalog(error)
      const basicsErrors = basicsErrorsOf(error)
      if (Object.keys(basicsErrors).length > 0)
        return onBasicsRejected(values.cityIds, basicsErrors)
      setFormError(applyProblem(error, ['cityIds'] as Path<CitiesValues>[], setError))
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-6">
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      {citiesFailed ? (
        <FormAlert>The list of cities couldn’t be loaded. Reload the page to try again.</FormAlert>
      ) : null}
      <CityPicker
        id="onboarding-cities"
        cities={cities}
        current={current}
        value={cityIds}
        onChange={(ids) =>
          setValue('cityIds', ids, { shouldValidate: errors.cityIds !== undefined })
        }
        error={errors.cityIds?.message}
        legend="Choose every city you’re happy to travel to"
      />
      <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => onBack(getValues('cityIds'))}
        >
          <ArrowLeft aria-hidden="true" />
          Back
        </Button>
        <Button type="submit" size="lg" disabled={isSubmitting} className="sm:ml-auto">
          {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {isSubmitting ? 'Saving…' : 'Save and continue'}
        </Button>
      </div>
    </form>
  )
}

function basicsErrorsOf(problem: unknown): BasicsErrors {
  if (!isProblem(problem)) return {}
  const fieldErrors = problem.fieldErrors ?? {}
  const errors: BasicsErrors = {}
  for (const field of BASICS_FIELDS) {
    const message = fieldErrors[field]
    if (message) errors[field] = message
  }
  return errors
}

function namesOf(cities: City[] | undefined, ids: string[]): string[] {
  const chosen = new Set(ids)
  return (cities ?? []).filter((city) => chosen.has(city.id)).map((city) => city.name)
}
