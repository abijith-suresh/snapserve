import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FormAlert } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { discoveryKeys, type PublicProvider, useProviderSlots } from '@/features/discovery/api'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { isProblem } from '@/shared/api/client'
import { AddressStep } from './address-step'
import { bookingKeys, type RevisedQuote, requestBooking, revisedQuoteOf } from './api'
import {
  type BookState,
  type BookStep,
  parseBookState,
  parseBookStep,
  sameInstant,
  stepSearch,
} from './book-state'
import { Shell } from './book-states'
import { bookingMinutes, quote } from './quote'
import { ReviewStep } from './review-step'
import { ADDRESS_FIELDS } from './schemas'
import { ServiceStep } from './service-step'
import { describeChanges, type ShownTerms } from './terms-changed'
import { useJobAddress } from './use-job-address'

const START_GONE = 'The time you picked is no longer free. Choose another one.'
const CHANGED_AND_GONE = 'This service changed and your time no longer fits. Choose another one.'
const SERVICE_GONE = 'That service is no longer offered. Choose another one.'

const TITLES = { 1: 'Service and time', 2: 'Address', 3: 'Check and send' } as const

/** What a history entry remembers about how its step was reached. */
interface StepState {
  /** Opened with Edit on the review: the review is the entry behind. */
  edit?: boolean
  /** The review had to be left to fix something: continuing goes straight back to it. */
  resume?: boolean
}

/** Booking a pro in three steps: service and time, address and note, then check and send. */
export function BookingFlow({ pro }: { pro: PublicProvider }) {
  const account = useSignedInAccount()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const entry = (location.state ?? {}) as StepState

  // The choices are held here and mirrored into the URL. Held, so that stepping back through
  // history moves between steps without bringing back a choice that has since been changed.
  const [state, setState] = useState(() => parseBookState(params))

  // The only service is chosen for the customer, but never in place of one they chose: a service
  // that has gone is reported, not swapped.
  const offering = state.service
    ? (pro.offerings.find((item) => item.id === state.service) ?? null)
    : pro.offerings.length === 1
      ? (pro.offerings[0] ?? null)
      : null
  const serviceGone = state.service !== null && offering === null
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

  const address = useJobAddress(pro, account.id)
  const { form } = address
  const { isSubmitting } = form.formState

  const [notice, setNotice] = useState<string | null>(null)
  const [errors, setErrors] = useState<{ service?: string; time?: string; length?: string }>({})
  const [formError, setFormError] = useState<ReactNode>(null)
  // The pro's new terms after a 409, until the server answers again or the customer changes the
  // service or length. Kept as data, so what the page says always follows the choices.
  const [revision, setRevision] = useState<{
    offeringId: string
    shown: ShownTerms
    revised: RevisedQuote
  } | null>(null)

  // A step opens only once the ones before it are complete.
  const asked = parseBookStep(params)
  const timeKnown = !(minutes !== null && state.start !== null && slots.isPending)
  const timeChosen = offering !== null && start !== null
  // The URL takes a moment to catch up with what is shown. Until it does, choosing something must
  // not move the page on by itself: on one history entry the step only ever falls back, and a link
  // without a step is judged once.
  const landed = useRef<{ key: string; step: BookStep } | null>(null)
  const wanted: BookStep =
    landed.current?.key === location.key
      ? landed.current.step
      : (asked ?? landed.current?.step ?? (timeChosen || !timeKnown ? 2 : 1))
  const step: BookStep | null = isSubmitting
    ? wanted
    : wanted === 1
      ? 1
      : !timeKnown
        ? null
        : !timeChosen
          ? 1
          : wanted === 2
            ? 2
            : !address.ready
              ? null
              : address.complete
                ? 3
                : 2

  // Set once the request is made, so nothing rewrites the URL on the way to the booking.
  const done = useRef(false)
  // The history entry a change of step was asked from, until the router has left it. Navigation
  // lands a render or more later, and rewriting the URL meanwhile would cancel it.
  const leaving = useRef<string | null>(null)
  useEffect(() => {
    if (step === null || done.current) return
    landed.current = { key: location.key, step }
    if (leaving.current === location.key) return
    const search = stepSearch(state, step)
    if (search === params.toString()) return
    setParams(new URLSearchParams(search), {
      replace: true,
      preventScrollReset: true,
      state: asked === 3 && step < 3 ? { resume: true } : location.state,
    })
  })

  // Focus, and so the announcement, follows a change of step.
  const heading = useRef<HTMLHeadingElement>(null)
  const shownStep = useRef<BookStep | null>(null)
  const focusField = useRef<(typeof ADDRESS_FIELDS)[number] | null>(null)
  useEffect(() => {
    if (step === null || shownStep.current === step) return
    const moved = shownStep.current !== null
    shownStep.current = step
    if (step === 2 && focusField.current) form.setFocus(focusField.current)
    else if (moved) heading.current?.focus()
    focusField.current = null
  })

  const goTo = (next: BookStep, options: { replace?: boolean; state?: StepState } = {}) => {
    leaving.current = location.key
    setParams(new URLSearchParams(stepSearch(state, next)), options)
  }

  const update = (patch: Partial<BookState>) => {
    setErrors({})
    setNotice(null)
    setFormError(null)
    // Any choice pins the service, so it can't change underneath the customer.
    setState((current) => ({
      ...current,
      service: current.service ?? offering?.id ?? null,
      ...patch,
    }))
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: discoveryKeys.provider(pro.id) })

  const servicesRef = useRef<HTMLFieldSetElement>(null)
  const startsRef = useRef<HTMLFieldSetElement>(null)
  const focusFirst = (group: HTMLElement | null) =>
    group?.querySelector<HTMLInputElement>('input')?.focus()

  /** Leaves a completed step: back to the review if that is where the person came from. */
  const proceed = (from: 1 | 2) => {
    if (entry.edit) {
      leaving.current = location.key
      navigate(-1)
    } else if (entry.resume) goTo(3, { replace: true })
    else goTo(from === 1 ? 2 : 3)
  }

  const continueFromService = () => {
    if (checkingTime) return
    if (!offering) {
      setErrors({ service: 'Choose a service' })
      focusFirst(servicesRef.current)
      return
    }
    if (!start) {
      setErrors({ time: 'Choose a start time' })
      focusFirst(startsRef.current)
      return
    }
    setErrors({})
    setNotice(null)
    proceed(1)
  }

  const continueFromAddress = async () => {
    const valid = await form.trigger([...ADDRESS_FIELDS], { shouldFocus: false })
    const served = pro.cities.some((city) => city.slug === form.getValues('citySlug'))
    if (valid && !served) form.setError('citySlug', { message: 'Choose a city' })
    if (!valid || !served) {
      const first = ADDRESS_FIELDS.find((field) => form.getFieldState(field).error)
      if (first) form.setFocus(first)
      return
    }
    setFormError(null)
    proceed(2)
  }

  /** Shows the pro's new terms everywhere, as the server now prices them. */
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

  const send = form.handleSubmit(async (values) => {
    setFormError(null)
    setNotice(null)
    if (!offering || !start || !minutes || !price || checkingTime) return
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
      done.current = true
      address.forget()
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
      // Replaces the review, so Back doesn't offer to send the same request again.
      navigate(`/bookings/${data.id}`, { replace: true, state: { justBooked: true } })
      void refresh()
      return
    }

    const fieldErrors = isProblem(error) ? (error.fieldErrors ?? {}) : {}
    const revised = response.status === 409 ? revisedQuoteOf(error) : null
    if (revised) {
      // The pro changed the service since the page loaded. Show the new terms, keep every choice
      // (the length too, unless it is now below the minimum) and let one press agree to them.
      applyRevision(offering.id, revised)
      if (revised.pricingType === 'HOURLY' && revised.bookedMinutes !== minutes) {
        setState((current) => ({ ...current, duration: revised.bookedMinutes }))
      }
      setRevision({
        offeringId: offering.id,
        shown: { terms: offering, minutes, total: price.total },
        revised,
      })
      return
    }
    if (response.status === 409 && fieldErrors.start) {
      // Someone else got there first. Without a time, the first step is where the page lands.
      update({ start: null })
      setNotice(fieldErrors.start)
      void refresh()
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
      void refresh()
      return
    }
    if (response.status === 400 && fieldErrors.durationMinutes) {
      setErrors({ length: fieldErrors.durationMinutes })
      goTo(1, { replace: true, state: { resume: true } })
      return
    }
    if (response.status === 409 && isProblem(error) && Object.keys(fieldErrors).length === 0) {
      // Too many open requests, or the pro stopped taking bookings: nothing here to fix.
      setFormError(
        <FormAlert>
          {error.detail}{' '}
          <Link to="/bookings" className="font-semibold underline underline-offset-2">
            See my bookings
          </Link>
        </FormAlert>
      )
      void refresh()
      return
    }
    if (response.status === 400) {
      const message = applyProblem(error, ADDRESS_FIELDS, form.setError)
      if (message) setFormError(<FormAlert>{message}</FormAlert>)
      else {
        focusField.current = ADDRESS_FIELDS.find((field) => fieldErrors[field]) ?? null
        goTo(2, { replace: true, state: { resume: true } })
      }
      void refresh()
      return
    }
    if (response.status >= 500) setRevision(agreeing)
    setFormError(
      <FormAlert>
        {isProblem(error) && response.status < 500
          ? error.detail
          : 'Something went wrong on our side. Try again in a moment.'}
      </FormAlert>
    )
    // A pro or service that has gone shows as such once refetched.
    if (response.status === 404) void refresh()
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (step === 1) continueFromService()
    else if (step === 2) void continueFromAddress()
    else void send(event)
  }

  const revised = revision && offering?.id === revision.offeringId ? revision : null
  const stepNotice =
    step === 1
      ? (notice ??
        (serviceGone ? SERVICE_GONE : startGone ? (revised ? CHANGED_AND_GONE : START_GONE) : null))
      : null
  const waiting = isSubmitting || (checkingTime && step !== 2)

  return (
    <Shell title={`Book ${pro.displayName} | SnapServe`}>
      <Link
        to={`/pros/${pro.id}`}
        className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-sm px-1 font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to profile
      </Link>
      <h1 className="mt-1 break-words font-bold text-headline">Book {pro.displayName}</h1>

      {step === null ? (
        <div role="status" className="mt-8 space-y-4">
          <span className="sr-only">Loading your booking</span>
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : (
        <form noValidate onSubmit={onSubmit} aria-labelledby="step-heading" className="mt-8">
          <h2
            key={step}
            id="step-heading"
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-24 rounded-sm font-bold text-title outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className="block font-medium text-muted-foreground text-sm tracking-normal">
              Step {step} of 3
            </span>
            {TITLES[step]}
          </h2>

          {stepNotice ? (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-signal-soft px-4 py-3 font-semibold text-signal-foreground"
            >
              {stepNotice}
            </p>
          ) : null}

          <div className="mt-6">
            {step === 1 ? (
              <ServiceStep
                pro={pro}
                offering={offering}
                minutes={minutes}
                price={price}
                errors={errors}
                onService={(id) => {
                  setRevision(null)
                  update({ service: id, duration: null, start: null })
                }}
                onLength={(duration) => {
                  setRevision(null)
                  update({ duration, start: null })
                }}
                times={{
                  slots: slots.data,
                  pending: slots.isPending,
                  failed: slots.isError && !slots.data,
                  stale: slots.isPlaceholderData,
                  onRetry: () => void slots.refetch(),
                  date: state.date,
                  start,
                  // A time belongs to its day: don't keep one the page no longer shows.
                  onDate: (date) => update({ date, start: null }),
                  onStart: (value, date) => update({ start: value, date }),
                }}
                servicesRef={servicesRef}
                startsRef={startsRef}
              />
            ) : step === 2 ? (
              address.ready ? (
                <AddressStep pro={pro} address={address} />
              ) : (
                <div role="status">
                  <span className="sr-only">Loading your address</span>
                  <Skeleton className="h-40 w-full rounded-2xl" />
                </div>
              )
            ) : offering && start && minutes && price ? (
              <ReviewStep
                title={offering.title}
                start={start}
                minutes={minutes}
                timeZone={pro.timeZone}
                price={price}
                address={{
                  line1: address.values.addressLine1,
                  line2: address.values.addressLine2,
                  city:
                    pro.cities.find((city) => city.slug === address.values.citySlug)?.name ?? '',
                  postalCode: address.values.postalCode,
                }}
                note={address.values.note.trim()}
                changes={revised ? describeChanges(revised.shown, revised.revised) : []}
                onEdit={(target) => goTo(target, { state: { edit: true } })}
              />
            ) : null}
          </div>

          {/* Stays within reach on a phone, however long the step is. */}
          <div className="sticky bottom-0 z-10 -mx-5 mt-6 grid gap-3 border-t bg-background px-5 py-3 sm:static sm:mx-0 sm:border-0 sm:p-0">
            {step === 3 ? formError : null}
            <Button
              type="submit"
              size="lg"
              className="w-full sm:w-auto sm:min-w-56 sm:justify-self-start"
              disabled={waiting || (step === 2 && !address.ready)}
            >
              {waiting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {isSubmitting
                ? 'Sending your request…'
                : waiting
                  ? 'Checking your time…'
                  : step < 3
                    ? 'Continue'
                    : revised
                      ? 'Agree and send'
                      : 'Send request'}
            </Button>
          </div>
        </form>
      )}
    </Shell>
  )
}
