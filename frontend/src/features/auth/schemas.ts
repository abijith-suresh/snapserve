import { z } from 'zod'

/** Mirrors the API's RegisterRequest rules, so most mistakes are caught before a round trip. */
export const PASSWORD_MIN_LENGTH = 10
const PASSWORD_MAX_BYTES = 72

/**
 * The API's default access-token lifetime: how long another device can stay signed in after a
 * password reset or change has ended its session.
 */
export const ACCESS_TOKEN_MINUTES = 15

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email address')
  .max(320, 'Use at most 320 characters')

const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine(
    (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    'Use a shorter password (at most 72 bytes)'
  )

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
})

export type LoginValues = z.infer<typeof loginSchema>

export const signupSchema = z.object({
  role: z.enum(['CUSTOMER', 'PROVIDER'], { error: 'Choose customer or pro' }),
  displayName: z.string().trim().min(1, 'Enter your name').max(120, 'Use at most 120 characters'),
  email: email.pipe(z.email('Enter a valid email address')),
  password: newPassword,
})

export type SignupValues = z.infer<typeof signupSchema>
export type SignupRole = SignupValues['role']

export const forgotPasswordSchema = z.object({
  email: email.pipe(z.email('Enter a valid email address')),
})

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>

export const resetPasswordSchema = z
  .object({ newPassword, confirmPassword: z.string() })
  .refine((values) => values.confirmPassword === values.newPassword, {
    path: ['confirmPassword'],
    message: 'The two passwords don’t match',
  })

export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>
