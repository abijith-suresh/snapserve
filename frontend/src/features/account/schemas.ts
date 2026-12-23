import { z } from 'zod'
import { PASSWORD_MIN_LENGTH } from '@/features/auth/schemas'
import { PHONE_PATTERN } from '@/features/pro/schemas'

const PASSWORD_MAX_BYTES = 72

const displayName = z
  .string()
  .trim()
  .min(1, 'Enter your name')
  .max(120, 'Use at most 120 characters')

const phone = z.string().trim().max(32, 'Use at most 32 characters')
const PHONE_MESSAGE = 'Enter a valid phone number, like +91 98765 43210'

/** Customers may leave the phone empty; pros may not, because customers reach them on it. */
export function detailsSchema(options: { phoneRequired: boolean }) {
  return z.object({
    displayName,
    phone: phone
      .refine((value) => value === '' || PHONE_PATTERN.test(value), PHONE_MESSAGE)
      .refine((value) => !options.phoneRequired || value !== '', 'Enter a phone number'),
  })
}

export type DetailsValues = z.infer<ReturnType<typeof detailsSchema>>
export const DETAILS_FIELDS = ['displayName', 'phone'] as const

export const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
      .refine(
        (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
        'Use a shorter password (at most 72 bytes)'
      ),
    confirmPassword: z.string(),
  })
  .superRefine((values, context) => {
    if (values.confirmPassword !== values.newPassword) {
      context.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'The two passwords don’t match',
      })
    }
  })

export type PasswordValues = z.infer<typeof passwordSchema>
export const PASSWORD_FIELDS = ['currentPassword', 'newPassword'] as const

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** A quick check before uploading; the API still decides from the file's content. */
export function photoProblem(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) return 'Choose a JPEG, PNG or WebP image'
  if (file.size > PHOTO_MAX_BYTES) return 'The image must be 5 MB or smaller'
  return null
}

/** Mirrors the API's rules for a saved address. */
export const savedAddressSchema = z.object({
  line1: z
    .string()
    .trim()
    .min(1, 'Enter the house or flat and street')
    .max(200, 'Use at most 200 characters'),
  line2: z.string().trim().max(200, 'Use at most 200 characters'),
  citySlug: z.string().min(1, 'Choose a city'),
  postalCode: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, 'Enter a 6-digit PIN code'),
})

export type SavedAddressValues = z.infer<typeof savedAddressSchema>
export const SAVED_ADDRESS_FIELDS = ['line1', 'line2', 'citySlug', 'postalCode'] as const
