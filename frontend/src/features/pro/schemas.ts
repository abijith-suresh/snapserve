import { z } from 'zod'
import type {
  CreateOfferingRequest,
  Offering,
  ProviderProfile,
  ProviderProfileRequest,
} from './api'
import { parsePrice } from './format'

/** Mirrors the API's rules for a pro's profile, so most mistakes are caught before a round trip. */
/** 7 to 15 digits, with spaces, brackets and dashes and an optional leading +. */
export const PHONE_PATTERN = /^(?=(?:\D*\d){7,15}\D*$)\+?[0-9][0-9 ()-]*[0-9]$/

export const basicsSchema = z.object({
  displayName: z.string().trim().min(1, 'Enter your name').max(120, 'Use at most 120 characters'),
  headline: z.string().trim().min(1, 'Add a headline').max(160, 'Use at most 160 characters'),
  bio: z
    .string()
    .trim()
    .min(1, 'Tell customers about your work')
    .max(2000, 'Use at most 2000 characters'),
  phone: z
    .string()
    .trim()
    .min(1, 'Enter a phone number')
    .max(32, 'Use at most 32 characters')
    .regex(PHONE_PATTERN, 'Enter a valid phone number, like +91 98765 43210'),
  yearsExperience: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || (/^\d{1,2}$/.test(value) && Number(value) <= 80),
      'Enter a number from 0 to 80'
    ),
})

export type BasicsValues = z.infer<typeof basicsSchema>
export const BASICS_FIELDS = ['displayName', 'headline', 'bio', 'phone', 'yearsExperience'] as const

export const citiesSchema = z.object({
  cityIds: z.array(z.string()).min(1, 'Choose at least one city'),
})

export type CitiesValues = z.infer<typeof citiesSchema>

/** The profile section edits everything but the phone, which is one of the account's details. */
export const profileSchema = basicsSchema.omit({ phone: true }).extend(citiesSchema.shape)
export type ProfileValues = z.infer<typeof profileSchema>

export function basicsFrom(profile: ProviderProfile): BasicsValues {
  return {
    displayName: profile.displayName,
    headline: profile.headline ?? '',
    bio: profile.bio ?? '',
    phone: profile.phone ?? '',
    yearsExperience: profile.yearsExperience == null ? '' : String(profile.yearsExperience),
  }
}

export function toProfileRequest(basics: BasicsValues, cityIds: string[]): ProviderProfileRequest {
  const years = basics.yearsExperience.trim()
  return {
    displayName: basics.displayName.trim(),
    headline: basics.headline.trim(),
    bio: basics.bio.trim(),
    phone: basics.phone.trim(),
    yearsExperience: years === '' ? undefined : Number(years),
    cityIds,
  }
}

const MAX_PRICE = 1_000_000

/**
 * The offering form keeps what was typed as strings; durations are picked from 30-minute steps.
 * Rules that depend on the pricing type are checked together so each lands on its own field.
 */
export const offeringSchema = z
  .object({
    categoryId: z.string().min(1, 'Choose a category'),
    title: z
      .string()
      .trim()
      .min(1, 'Give the service a title')
      .max(120, 'Use at most 120 characters'),
    description: z.string().max(2000, 'Use at most 2000 characters'),
    pricingType: z.enum(['FIXED', 'HOURLY'], { error: 'Choose a fixed price or an hourly rate' }),
    price: z.string(),
    durationMinutes: z.string(),
    minimumDurationMinutes: z.string(),
  })
  .superRefine((values, context) => {
    const price = parsePrice(values.price)
    const priceError =
      values.price.trim() === ''
        ? values.pricingType === 'HOURLY'
          ? 'Enter your hourly rate'
          : 'Enter a price'
        : Number.isNaN(price)
          ? 'Enter an amount like 499 or 499.50'
          : price <= 0
            ? 'Enter an amount above ₹0'
            : price > MAX_PRICE
              ? 'Use at most ₹10,00,000'
              : null
    if (priceError) context.addIssue({ code: 'custom', path: ['price'], message: priceError })

    if (values.pricingType === 'FIXED' && values.durationMinutes === '') {
      context.addIssue({
        code: 'custom',
        path: ['durationMinutes'],
        message: 'Choose how long it takes',
      })
    }
    if (values.pricingType === 'HOURLY' && values.minimumDurationMinutes === '') {
      context.addIssue({
        code: 'custom',
        path: ['minimumDurationMinutes'],
        message: 'Choose the shortest booking you take',
      })
    }
  })

export type OfferingValues = z.infer<typeof offeringSchema>
export const OFFERING_FIELDS = [
  'categoryId',
  'title',
  'description',
  'pricingType',
  'price',
  'durationMinutes',
  'minimumDurationMinutes',
] as const

export const EMPTY_OFFERING: OfferingValues = {
  categoryId: '',
  title: '',
  description: '',
  pricingType: 'FIXED',
  price: '',
  durationMinutes: '60',
  minimumDurationMinutes: '60',
}

export function offeringValuesFrom(offering: Offering): OfferingValues {
  return {
    categoryId: offering.category.id,
    title: offering.title,
    description: offering.description ?? '',
    pricingType: offering.pricingType,
    price: String(offering.price),
    durationMinutes: String(offering.durationMinutes ?? 60),
    minimumDurationMinutes: String(offering.minimumDurationMinutes ?? 60),
  }
}

/** Only the chosen pricing type's duration is sent; the API rejects the other one. */
export function toOfferingRequest(values: OfferingValues): CreateOfferingRequest {
  const fixed = values.pricingType === 'FIXED'
  return {
    categoryId: values.categoryId,
    title: values.title.trim(),
    description: values.description.trim(),
    pricingType: values.pricingType,
    price: parsePrice(values.price),
    durationMinutes: fixed ? Number(values.durationMinutes) : undefined,
    minimumDurationMinutes: fixed ? undefined : Number(values.minimumDurationMinutes),
  }
}
