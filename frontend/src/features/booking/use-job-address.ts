import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import type { PublicProvider } from '@/features/discovery/api'
import { type SavedAddress, useSavedAddress } from './api'
import { readDraft, writeDraft } from './draft'
import { type AddressValues, addressSchema } from './schemas'

const addressOnly = addressSchema.pick({
  addressLine1: true,
  addressLine2: true,
  citySlug: true,
  postalCode: true,
})

const FIELDS = ['addressLine1', 'addressLine2', 'citySlug', 'postalCode'] as const

/**
 * The address and note of a booking: a form that starts from the draft or the saved address, and
 * knows whether "Save as my address" should be ticked.
 */
export function useJobAddress(pro: PublicProvider, accountId: string) {
  const saved = useSavedAddress()
  const [draft] = useState(() => readDraft(accountId, pro.id))
  const onlyCity = pro.cities.length === 1 ? (pro.cities[0]?.slug ?? '') : ''
  const form = useForm<AddressValues>({
    resolver: zodResolver(addressSchema),
    // The flow moves focus itself: a field may be on a step that isn't showing yet.
    shouldFocusError: false,
    defaultValues: {
      addressLine1: '',
      addressLine2: '',
      citySlug: onlyCity,
      postalCode: '',
      ...draft?.address,
      note: draft?.note ?? '',
      saveAddress: draft?.saveAddress ?? true,
    },
  })
  // Subscribes to every change; getValues is read so a reset shows in the same render.
  useWatch({ control: form.control })
  const values = form.getValues()
  const { dirtyFields } = form.formState
  const touched = FIELDS.some((field) => dirtyFields[field])

  const savedAddress = saved.data
  const savedCity = pro.cities.find(
    (item) => item.name.toLowerCase() === savedAddress?.city?.toLowerCase()
  )
  const hasSaved = Boolean(savedAddress?.line1)
  const elsewhere = hasSaved && Boolean(savedAddress?.city) && !savedCity
  const savedValues = {
    addressLine1: savedAddress?.line1 ?? '',
    addressLine2: savedAddress?.line2 ?? '',
    citySlug: savedCity?.slug ?? onlyCity,
    postalCode: savedAddress?.postalCode ?? '',
  }
  const usable = hasSaved && savedCity !== undefined && addressOnly.safeParse(savedValues).success

  // Start from the saved address once it arrives, unless the person already has one of their own or
  // it is in a city this pro doesn't serve.
  const [prefilled, setPrefilled] = useState(false)
  useEffect(() => {
    if (prefilled || !savedAddress) return
    setPrefilled(true)
    if (!savedAddress.line1 || draft?.address || touched || elsewhere) return
    form.reset({
      ...form.getValues(),
      ...savedValues,
      citySlug: savedCity?.slug ?? form.getValues('citySlug'),
    })
  })
  const ready = !saved.isPending && (prefilled || !savedAddress)

  const differsFromSaved =
    hasSaved &&
    !sameAddress(savedAddress, {
      line1: values.addressLine1,
      line2: values.addressLine2,
      city: pro.cities.find((item) => item.slug === values.citySlug)?.name ?? '',
      postalCode: values.postalCode,
    })

  // Saving replaces the saved address, so the box starts ticked only when there is none yet or the
  // address entered is the saved one. Once the person ticks or unticks it, their choice stands.
  const saveChosen = useRef(draft?.saveChosen ?? false)
  useEffect(() => {
    if (!ready || saveChosen.current || form.getValues('saveAddress') === !differsFromSaved) return
    form.setValue('saveAddress', !differsFromSaved)
  }, [ready, differsFromSaved, form])

  const [other, setOther] = useState(false)
  // A refused address has to be on show to be fixed, even when it is the saved one.
  const refused = FIELDS.some((field) => form.formState.errors[field])
  const showSaved = usable && !other && !differsFromSaved && !refused

  // Set once the request is sent, so nothing writes the draft back.
  const sent = useRef(false)
  useEffect(() => {
    if (!ready || sent.current) return
    // A city picked before the street counts too; the only city there is was not picked.
    const typed =
      Boolean(
        values.addressLine1 ||
          values.addressLine2 ||
          values.postalCode ||
          values.citySlug !== onlyCity
      ) &&
      (!hasSaved || differsFromSaved)
    writeDraft(
      accountId,
      pro.id,
      typed || values.note || saveChosen.current
        ? {
            note: values.note,
            saveAddress: values.saveAddress,
            saveChosen: saveChosen.current,
            address: typed
              ? {
                  addressLine1: values.addressLine1,
                  addressLine2: values.addressLine2,
                  citySlug: values.citySlug,
                  postalCode: values.postalCode,
                }
              : undefined,
          }
        : null
    )
  })

  const set = (next: Omit<AddressValues, 'note' | 'saveAddress'>) => {
    for (const field of FIELDS) form.setValue(field, next[field], { shouldDirty: true })
    form.clearErrors(FIELDS)
  }

  const saveField = form.register('saveAddress')

  return {
    form,
    values,
    ready,
    hasSaved,
    /** The saved address is in a city this pro doesn't work in; its name. */
    savedElsewhere: elsewhere ? (savedAddress?.city ?? null) : null,
    usable,
    showSaved,
    complete:
      addressSchema.safeParse(values).success &&
      pro.cities.some((city) => city.slug === values.citySlug),
    enterAnother: () => {
      setOther(true)
      set({ addressLine1: '', addressLine2: '', citySlug: onlyCity, postalCode: '' })
    },
    pickSaved: () => {
      setOther(false)
      set(savedValues)
    },
    saveField: {
      ...saveField,
      onChange: (event: Parameters<typeof saveField.onChange>[0]) => {
        saveChosen.current = true
        return saveField.onChange(event)
      },
    },
    forget: () => {
      sent.current = true
      writeDraft(accountId, pro.id, null)
    },
  }
}

export type JobAddress = ReturnType<typeof useJobAddress>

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
