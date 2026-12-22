import { z } from 'zod'

/** Mirrors the API's CreateBookingRequest address and note rules. */
export const addressSchema = z.object({
  addressLine1: z
    .string()
    .trim()
    .min(1, 'Enter the house or flat and street')
    .max(200, 'Use at most 200 characters'),
  addressLine2: z.string().trim().max(200, 'Use at most 200 characters'),
  citySlug: z.string().min(1, 'Choose a city'),
  postalCode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Enter a 6-digit PIN code'),
  note: z.string().trim().max(1000, 'Use at most 1000 characters'),
  saveAddress: z.boolean(),
})

export type AddressValues = z.infer<typeof addressSchema>

/** Fields the API may name in fieldErrors that live on this form, in page order. */
export const ADDRESS_FIELDS = [
  'addressLine1',
  'addressLine2',
  'citySlug',
  'postalCode',
  'note',
] as const satisfies readonly (keyof AddressValues)[]

export const NOTE_MAX = 1000
