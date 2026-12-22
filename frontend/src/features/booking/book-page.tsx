import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CalendarOff, UserRound, UserX } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type FieldErrors, useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { EmptyState, ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FormAlert, SelectField, TextAreaField, TextField } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { categoryIcon } from '@/features/catalog/categories'
import {
  discoveryKeys,
  type PublicOffering,
  type PublicProvider,
  useProvider,
  useProviderSlots,
} from '@/features/discovery/api'
import { firstName } from '@/features/discovery/format'
import { ApiError } from '@/features/pro/api'
import { describePrice, formatDuration } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { isProblem } from '@/shared/api/client'
import {
  bookingKeys,
  type RevisedQuote,
  requestBooking,
  revisedQuoteOf,
  type SavedAddress,
  useSavedAddress,
} from './api'
import { type BookState, bookSearch, parseBookState, sameInstant } from './book-state'
import { BookingSummary } from './booking-summary'
import { bookingMinutes, hourlyLengths, quote } from './quote'
import { ADDRESS_FIELDS, type AddressValues, addressSchema, NOTE_MAX } from './schemas'
import { Step } from './step'
import { type ShownTerms, TermsChanged } from './terms-changed'
import { TimePicker } from './time-picker'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FORM_ID = 'booking-form'
const START_GONE = 'The time you picked is no longer free. Choose another one.'

/** Booking a pro: service, length, time, address and note, then send the request. */
export function BookPage() {
  const { proId = '' } = useParams()
  const account = useSignedInAccount()
  if (!UUID.test(proId)) return <NotListed />
  if (account.role !== 'CUSTOMER') return <CustomersOnly proId={proId} />
  // Keyed by account too: after a switch in another tab, nothing typed carries over.
  return <BookFlow key={`${account.id} ${proId}`} proId={proId} />
}

function BookFlow({ proId }: { proId: string }) {
  const pro = useProvider(proId)
  // Ahead of the data: a refetch that finds the pro gone leaves the old one in the cache. Any
  // other failure keeps the form, and what has been typed into it.
  if (pro.error instanceof ApiError && pro.error.status === 404) return <NotListed />
  if (pro.data) {
    return pro.data.bookable ? <BookingForm pro={pro.data} /> : <NotTakingBookings pro={pro.data} />
  }
  if (pro.isError) {
    return (
      <Shell title="Book a pro | SnapServe">
        <ErrorState
          titleAs="h1"
          title="The booking page couldn’t be loaded"
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void pro.refetch()} disabled={pro.isFetching}>
              {pro.isFetching ? 'Trying again…' : 'Try again'}
            </Button>
          }
        />
      </Shell>
    )
  }
  return <BookSkeleton />
}

function BookingForm({ pro }: { pro: PublicProvider }) {
  const account = useSignedInAccount()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const state = parseBookState(params)
  const name = firstName(pro.displayName)

  // The only service is chosen for the customer, but never in place of one they chose: a service
  // that has gone is reported, not swapped.
  const offering = state.service
    ? (pro.offerings.find((item) => item.id === state.service) ?? null)
    : pro.offerings.length === 1
      ? (pro.offerings[0] ?? null)
      : null
  const serviceGone = state.service !== null && offering === null
  const goneMessage = `${name} no longer offers that service. Choose another.`
  const minutes = offering ? bookingMinutes(offering, state.duration) : null
  const price = offering && minutes ? quote(offering, minutes) : null

  const slots = useProviderSlots(pro.id, minutes)
  const days = slots.data?.days ?? []
  const startFree =
    state.start !== null && days.some((day) => day.starts.some((s) => sameInstant(s, state.start)))
  // The times on screen are still the previous length's, so they can't vouch for the chosen start.
  const checkingTime = minutes !== null && state.start !== null && slots.isPlaceholderData
  const start = startFree || checkingTime ? state.start : null
  const startGone =
    state.start !== null && slots.isSuccess && !slots.isPlaceholderData && !startFree

  const [notice, setNotice] = useState<string | null>(null)
  const [stepErrors, setStepErrors] = useState<{
    service?: string
    time?: string
    length?: string
  }>({})
  const [formError, setFormError] = useState<ReactNode>(null)
  // The pro's new terms after a 409, until the server answers again or the customer changes a
  // choice. Kept as data, so what the alert says always follows the choices on the page.
  const [revision, setRevision] = useState<{
    offeringId: string
    shown: ShownTerms
    revised: RevisedQuote
  } | null>(null)
  const serviceHeading = useRef<HTMLHeadingElement>(null)
  const timeHeading = useRef<HTMLHeadingElement>(null)

  const update = (patch: Partial<BookState>) => {
    // Any choice pins the service in the URL, so it can't change underneath the customer.
    const next = { ...state, service: state.service ?? offering?.id ?? null, ...patch }
    setParams(new URLSearchParams(bookSearch(next)), {
      replace: true,
      preventScrollReset: true,
    })
  }

  const saved = useSavedAddress()
  const cityNames = pro.cities.map((city) => city.name)
  const form = useForm<AddressValues>({
    resolver: zodResolver(addressSchema),
    // Focus is handled by reportProblems, which also knows the steps outside the form's fields.
    shouldFocusError: false,
    defaultValues: {
      addressLine1: '',
      addressLine2: '',
      citySlug: pro.cities.length === 1 ? (pro.cities[0]?.slug ?? '') : '',
      postalCode: '',
      note: '',
      saveAddress: true,
    },
  })
  // Read during render: react-hook-form only tracks the parts of its state that rendering uses.
  const { errors, isSubmitting, dirtyFields } = form.formState
  const addressTouched = ADDRESS_FIELDS.some((field) => dirtyFields[field])
  const values = useWatch({ control: form.control })
  const note = values.note ?? ''
  const city = pro.cities.find((item) => item.slug === values.citySlug)?.name ?? ''

  // Start from the saved address once it arrives, unless the person has already started typing one
  // or it is in a city this pro doesn't serve.
  const savedAddress = saved.data
  const savedCity = pro.cities.find(
    (item) => item.name.toLowerCase() === savedAddress?.city?.toLowerCase()
  )
  const savedElsewhere = Boolean(savedAddress?.line1 && savedAddress.city) && !savedCity
  const prefilled = useRef(false)
  useEffect(() => {
    if (prefilled.current || !savedAddress) return
    prefilled.current = true
    if (!savedAddress.line1 || addressTouched || savedElsewhere) return
    form.reset({
      ...form.getValues(),
      addressLine1: savedAddress.line1,
      addressLine2: savedAddress.line2 ?? '',
      citySlug: savedCity?.slug ?? form.getValues('citySlug'),
      postalCode: savedAddress.postalCode ?? '',
    })
  }, [savedAddress, savedCity, savedElsewhere, addressTouched, form])

  // Saving replaces the saved address, so the box starts ticked only when there is none yet or the
  // address entered is the saved one. Once the person ticks or unticks it, their choice stands.
  const hasSaved = Boolean(savedAddress?.line1)
  const differsFromSaved =
    hasSaved &&
    !sameAddress(savedAddress, {
      line1: values.addressLine1 ?? '',
      line2: values.addressLine2 ?? '',
      city,
      postalCode: values.postalCode ?? '',
    })
  const saveChosen = useRef(false)
  useEffect(() => {
    if (saveChosen.current || form.getValues('saveAddress') === !differsFromSaved) return
    form.setValue('saveAddress', !differsFromSaved)
  }, [differsFromSaved, form])
  const saveField = form.register('saveAddress')

  const refreshSlots = () =>
    queryClient.invalidateQueries({ queryKey: discoveryKeys.provider(pro.id) })

  /** Shows the pro's new terms everywhere on the page, as the server now prices them. */
  const applyRevision = (offeringId: string, revised: RevisedQuote) => {
    queryClient.setQueryData<PublicProvider>(discoveryKeys.provider(pro.id), (current) =>
      current
        ? {
            ...current,
            offerings: current.offerings.map((item) =>
              item.id === offeringId
                ? {
                    ...item,
                    title: revised.title,
                    pricingType: revised.pricingType,
                    price: revised.unitPrice,
                    durationMinutes: revised.durationMinutes ?? undefined,
                    minimumDurationMinutes: revised.minimumDurationMinutes ?? undefined,
                  }
                : item
            ),
          }
        : current
    )
  }

  /** The choices above the address that are still missing. */
  const missingChoices = (): { service?: string; time?: string } => {
    if (!offering) return { service: serviceGone ? goneMessage : 'Choose a service' }
    if (!start || !minutes) return { time: 'Choose a start time' }
    return {}
  }

  /** Shows every step's problem at once and moves focus to the first one on the page. */
  const reportProblems = (fieldErrors: FieldErrors<AddressValues>) => {
    const missing = missingChoices()
    setStepErrors(missing)
    if (missing.service) {
      serviceHeading.current?.focus()
      return
    }
    if (missing.time) {
      timeHeading.current?.focus()
      return
    }
    const first = ADDRESS_FIELDS.find((field) => fieldErrors[field])
    if (first) form.setFocus(first)
  }

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    if (checkingTime) return
    if (!offering || !start || !minutes || !price) {
      reportProblems({})
      return
    }
    setStepErrors({})
    // The revised terms this send agrees to, if any. Their alert leaves while the request is out,
    // and comes back if the request fails without the server deciding anything.
    const agreeing = revision
    setRevision(null)

    let result: Awaited<ReturnType<typeof requestBooking>>
    try {
      result = await requestBooking({
        providerId: pro.id,
        offeringId: offering.id,
        start,
        durationMinutes: offering.pricingType === 'HOURLY' ? minutes : undefined,
        addressLine1: values.addressLine1,
        addressLine2: values.addressLine2 || undefined,
        citySlug: values.citySlug,
        postalCode: values.postalCode,
        note: values.note || undefined,
        saveAddress: values.saveAddress,
        // The server prices the booking; these say what this page showed, so a change by the pro
        // since then comes back as a revised quote instead of being booked unseen.
        expectedTerms: {
          title: offering.title,
          pricingType: offering.pricingType,
          currency: offering.currency,
          price: offering.price,
          durationMinutes: offering.durationMinutes,
          minimumDurationMinutes: offering.minimumDurationMinutes,
        },
        // Agreeing to a revision for the length it was priced for: send the server's own figure,
        // so rounding here can never bounce the request back again.
        expectedPrice:
          agreeing?.offeringId === offering.id && agreeing.revised.bookedMinutes === minutes
            ? agreeing.revised.agreedPrice
            : price.amount,
      })
    } catch {
      setRevision(agreeing)
      setFormError(<FormAlert>{NETWORK_ERROR}</FormAlert>)
      return
    }

    const { data, error, response } = result
    if (data) {
      queryClient.setQueryData(bookingKeys.one(account.id, data.id), data)
      void queryClient.invalidateQueries({ queryKey: bookingKeys.list(account.id) })
      if (values.saveAddress) {
        queryClient.setQueryData(bookingKeys.address(account.id), {
          line1: data.address.line1,
          line2: data.address.line2,
          city: data.address.city,
          postalCode: data.address.postalCode,
        })
      }
      void refreshSlots()
      navigate(`/bookings/${data.id}`, { state: { justBooked: true } })
      return
    }

    const fieldErrors = isProblem(error) ? (error.fieldErrors ?? {}) : {}
    const revised = response.status === 409 ? revisedQuoteOf(error) : null
    if (revised) {
      // The pro changed the service since the page loaded. Show the new terms, keep every choice
      // (the length too, unless it is now below the minimum) and let one click agree to them.
      applyRevision(offering.id, revised)
      if (revised.pricingType === 'HOURLY' && revised.bookedMinutes !== minutes) {
        update({ duration: revised.bookedMinutes })
      }
      setRevision({
        offeringId: offering.id,
        shown: { terms: offering, minutes, total: price.total },
        revised,
      })
      return
    }
    if (response.status === 409 && fieldErrors.start) {
      // Someone else got there first: show fresh times and ask for another.
      setNotice(fieldErrors.start)
      update({ start: null })
      void refreshSlots()
      timeHeading.current?.focus()
      return
    }
    if (response.status === 409 && fieldErrors.offeringId) {
      // Take the service off the page at once; its id stays chosen, so nothing replaces it.
      queryClient.setQueryData<PublicProvider>(discoveryKeys.provider(pro.id), (current) =>
        current
          ? { ...current, offerings: current.offerings.filter((item) => item.id !== offering.id) }
          : current
      )
      update({ service: offering.id, duration: null, start: null })
      void refreshSlots()
      serviceHeading.current?.focus()
      return
    }
    if (response.status === 400 && fieldErrors.durationMinutes) {
      setStepErrors({ length: fieldErrors.durationMinutes })
      return
    }
    if (response.status === 409 && isProblem(error) && Object.keys(fieldErrors).length === 0) {
      // Too many open requests, or the pro stopped taking bookings: nothing on the form to fix.
      setFormError(
        <FormAlert>
          {error.detail}{' '}
          <Link to="/bookings" className="font-semibold underline underline-offset-2">
            See my bookings
          </Link>
        </FormAlert>
      )
      return
    }
    if (response.status === 400) {
      const message = applyProblem(error, ADDRESS_FIELDS, form.setError)
      if (message) setFormError(<FormAlert>{message}</FormAlert>)
      return
    }
    if (response.status >= 500) setRevision(agreeing)
    setFormError(
      <FormAlert>
        {isProblem(error) && response.status < 500
          ? error.detail
          : 'Something went wrong on our side. Try again in a moment.'}{' '}
        {response.status === 404 ? (
          <Link to={`/pros/${pro.id}`} className="font-semibold underline underline-offset-2">
            Back to {name}’s page
          </Link>
        ) : null}
      </FormAlert>
    )
  }, reportProblems)

  const termsChanged =
    revision && offering?.id === revision.offeringId && price ? (
      <TermsChanged
        name={name}
        shown={revision.shown}
        revised={revision.revised}
        total={price.total}
        estimate={price.estimate}
        time={checkingTime ? 'checking' : start ? 'kept' : startGone ? 'gone' : 'checking'}
        formId={FORM_ID}
      />
    ) : null

  const isHourly = offering?.pricingType === 'HOURLY'
  const steps = {
    service: 1,
    length: 2,
    time: isHourly ? 3 : 2,
    address: isHourly ? 4 : 3,
    note: isHourly ? 5 : 4,
  }

  return (
    <Shell title={`Book ${pro.displayName} | SnapServe`}>
      <Link
        to={`/pros/${pro.id}`}
        className="inline-flex items-center gap-1.5 rounded-sm font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {pro.displayName}’s page
      </Link>
      <h1 className="mt-4 font-bold text-headline">Book {pro.displayName}</h1>
      <p className="mt-2 max-w-xl text-lead text-muted-foreground">
        Choose what you need and a free time. {name} gets your request and accepts or declines it.
      </p>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
        <form
          id={FORM_ID}
          noValidate
          onSubmit={(event) => void onSubmit(event)}
          aria-label={`Book ${pro.displayName}`}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-10"
        >
          <Step
            id="service"
            number={steps.service}
            title="What do you need?"
            done={offering !== null && !stepErrors.service}
            headingRef={serviceHeading}
          >
            <ServicePicker
              offerings={pro.offerings}
              selected={offering?.id ?? null}
              error={stepErrors.service ?? (serviceGone ? goneMessage : undefined)}
              onSelect={(id) => {
                setStepErrors({})
                setNotice(null)
                setFormError(null)
                setRevision(null)
                update({ service: id, duration: null, start: null })
              }}
            />
          </Step>

          {offering && isHourly ? (
            <Step
              id="length"
              number={steps.length}
              title="How long do you need?"
              description={`At least ${formatDuration(offering.minimumDurationMinutes ?? 30)}, in half-hour steps.`}
              done={minutes !== null && !stepErrors.length}
            >
              <div className="grid gap-3 sm:max-w-sm">
                <SelectField
                  id="booking-length"
                  label="Length"
                  value={minutes ?? ''}
                  error={stepErrors.length}
                  announceError
                  onChange={(event) => {
                    setStepErrors({})
                    setNotice(null)
                    setRevision(null)
                    update({ duration: Number(event.target.value), start: null })
                  }}
                >
                  {hourlyLengths(offering.minimumDurationMinutes ?? 30).map((length) => (
                    <option key={length} value={length}>
                      {formatDuration(length)}
                    </option>
                  ))}
                </SelectField>
                {price ? (
                  <p
                    aria-live="polite"
                    className="rounded-xl bg-accent px-4 py-3 text-accent-foreground text-sm"
                  >
                    {price.breakdown} ={' '}
                    <span className="font-bold tabular-nums">{price.total}</span>, an estimate.
                  </p>
                ) : null}
              </div>
            </Step>
          ) : null}

          <Step
            id="time"
            number={steps.time}
            title="When should they come?"
            description={
              minutes
                ? `Free start times for a ${formatDuration(minutes)} job.`
                : 'Choose a service first; free times depend on how long the job takes.'
            }
            done={start !== null && !stepErrors.time}
            headingRef={timeHeading}
          >
            {minutes ? (
              <TimePicker
                slots={slots.data}
                pending={slots.isPending}
                failed={slots.isError && !slots.data}
                refreshing={slots.isFetching}
                onRetry={() => void slots.refetch()}
                timeZone={pro.timeZone}
                date={state.date}
                start={start}
                onDate={(date) => {
                  setStepErrors({})
                  setNotice(null)
                  setRevision(null)
                  // A time belongs to its day: don't send one the page no longer shows.
                  update({ date, start: null })
                }}
                onStart={(value, date) => {
                  setStepErrors({})
                  setNotice(null)
                  setRevision(null)
                  update({ start: value, date })
                }}
                notice={notice ?? (startGone ? START_GONE : null)}
                error={stepErrors.time}
              />
            ) : (
              <p className="rounded-xl bg-muted p-4 text-muted-foreground text-sm">
                Pick a service above to see {name}’s free times.
              </p>
            )}
          </Step>

          <Step
            id="address"
            number={steps.address}
            title="Where is the job?"
            description={`${name} works in ${cityNames.join(', ')}.`}
            done={addressDone(values)}
          >
            {savedElsewhere ? (
              <p className="mb-5 rounded-xl bg-muted p-4 text-muted-foreground text-sm">
                Your saved address is in {savedAddress?.city}, where {name} doesn’t work. Enter the
                address for this job.
              </p>
            ) : null}
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                id="booking-line1"
                label="House or flat, and street"
                autoComplete="address-line1"
                className="sm:col-span-2"
                error={errors.addressLine1?.message}
                {...form.register('addressLine1')}
              />
              <TextField
                id="booking-line2"
                label="Area or landmark (optional)"
                autoComplete="address-line2"
                className="sm:col-span-2"
                error={errors.addressLine2?.message}
                {...form.register('addressLine2')}
              />
              <SelectField
                id="booking-city"
                label="City"
                autoComplete="address-level2"
                error={errors.citySlug?.message}
                {...form.register('citySlug')}
              >
                <option value="" disabled>
                  Choose a city
                </option>
                {pro.cities.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </SelectField>
              <TextField
                id="booking-pin"
                label="PIN code"
                autoComplete="postal-code"
                inputMode="numeric"
                maxLength={6}
                error={errors.postalCode?.message}
                {...form.register('postalCode')}
              />
              <label className="flex items-start gap-3 text-sm sm:col-span-2">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                  {...saveField}
                  onChange={(event) => {
                    saveChosen.current = true
                    void saveField.onChange(event)
                  }}
                />
                <span>
                  {hasSaved
                    ? 'Make this my saved address for next time.'
                    : 'Save this address for my next booking.'}{' '}
                  <span className="text-muted-foreground">
                    This booking keeps its own copy either way.
                  </span>
                </span>
              </label>
            </div>
          </Step>

          <Step
            id="note"
            number={steps.note}
            title="Anything they should know?"
            description="Optional. Gate codes, parking, what’s wrong: whatever helps."
            done={note.trim().length > 0 && !errors.note}
          >
            <TextAreaField
              id="booking-note"
              label={`Note for ${name}`}
              placeholder="The kitchen tap drips even when it’s fully closed."
              error={errors.note?.message}
              hint={`${note.length} of ${NOTE_MAX} characters`}
              {...form.register('note')}
            />
          </Step>
        </form>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <BookingSummary
            pro={pro}
            offering={offering}
            minutes={minutes}
            quote={price}
            start={start}
            city={city}
            formId={FORM_ID}
            submitting={isSubmitting}
            checkingTime={checkingTime}
            formError={
              termsChanged || formError ? (
                <div className="grid gap-3">
                  {termsChanged}
                  {formError}
                </div>
              ) : null
            }
          />
        </aside>
      </div>
    </Shell>
  )
}

const addressOnly = addressSchema.pick({
  addressLine1: true,
  addressLine2: true,
  citySlug: true,
  postalCode: true,
})

/** Whether the address fields hold a complete, valid address. */
function addressDone(values: Partial<AddressValues>) {
  return addressOnly.safeParse(values).success
}

function sameAddress(
  saved: SavedAddress | undefined,
  entered: { line1: string; line2: string; city: string; postalCode: string }
) {
  const norm = (value: string | null | undefined) => (value ?? '').trim().toLowerCase()
  return (
    norm(saved?.line1) === norm(entered.line1) &&
    norm(saved?.line2) === norm(entered.line2) &&
    norm(saved?.city) === norm(entered.city) &&
    norm(saved?.postalCode) === norm(entered.postalCode)
  )
}

function ServicePicker({
  offerings,
  selected,
  error,
  onSelect,
}: {
  offerings: PublicOffering[]
  selected: string | null
  error?: string
  onSelect: (id: string) => void
}) {
  return (
    <fieldset aria-describedby={error ? 'service-error' : undefined} className="min-w-0">
      <legend className="sr-only">Service</legend>
      {error ? (
        <p id="service-error" role="alert" className="mb-3 font-medium text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <div className="grid gap-3">
        {offerings.map((item) => {
          const Icon = categoryIcon(item.category.slug)
          const price = describePrice(item)
          const checked = item.id === selected
          return (
            <label
              key={item.id}
              className={cn(
                'flex cursor-pointer items-start gap-4 rounded-2xl border bg-card p-4 transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50 sm:p-5',
                checked
                  ? 'border-primary shadow-sm ring-1 ring-primary'
                  : 'hover:border-foreground/40'
              )}
            >
              <input
                type="radio"
                name="service"
                value={item.id}
                checked={checked}
                onChange={() => onSelect(item.id)}
                className="mt-1 size-4 shrink-0 accent-primary"
              />
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-muted-foreground text-sm">{item.category.name}</span>
                <span className="block break-words font-semibold leading-snug">{item.title}</span>
                {price.detail ? (
                  <span className="mt-1 block text-muted-foreground text-sm">{price.detail}</span>
                ) : null}
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-bold text-lg tabular-nums">{price.amount}</span>
                <span className="block text-muted-foreground text-xs">{price.unit}</span>
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-6 pb-16 sm:px-8 lg:pt-10 lg:pb-24">
      <title>{title}</title>
      {children}
    </div>
  )
}

function CustomersOnly({ proId }: { proId: string }) {
  return (
    <Shell title="Booking is for customers | SnapServe">
      <EmptyState
        titleAs="h1"
        icon={UserRound}
        title="Booking is for customer accounts"
        description={
          <p>
            You’re signed in with a pro or admin account, which can’t book. Sign up as a customer to
            book a pro.
          </p>
        }
        actions={
          <Button asChild variant="outline">
            <Link to={`/pros/${proId}`}>Back to the pro’s page</Link>
          </Button>
        }
      />
    </Shell>
  )
}

function NotTakingBookings({ pro }: { pro: PublicProvider }) {
  return (
    <Shell title={`Book ${pro.displayName} | SnapServe`}>
      <EmptyState
        titleAs="h1"
        icon={CalendarOff}
        title={`${firstName(pro.displayName)} isn’t taking bookings right now`}
        description={<p>They haven’t set working hours yet. Plenty of other pros are ready.</p>}
        actions={
          <>
            <Button asChild>
              <Link to="/pros">Find another pro</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`/pros/${pro.id}`}>Back to their page</Link>
            </Button>
          </>
        }
      />
    </Shell>
  )
}

function NotListed() {
  return (
    <Shell title="Pro not found | SnapServe">
      <EmptyState
        titleAs="h1"
        icon={UserX}
        title="This pro isn’t listed"
        description={<p>They may have paused their services, or the link may be wrong.</p>}
        actions={
          <Button asChild>
            <Link to="/pros">Find a pro</Link>
          </Button>
        }
      />
    </Shell>
  )
}

function BookSkeleton() {
  return (
    <div role="status" className="mx-auto w-full max-w-6xl px-5 pt-6 pb-16 sm:px-8 lg:pt-10">
      <span className="sr-only">Loading the booking page</span>
      <Skeleton className="h-4 w-32" />
      <Skeleton className="mt-5 h-10 w-2/3 max-w-md" />
      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
        <div className="space-y-4">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    </div>
  )
}
