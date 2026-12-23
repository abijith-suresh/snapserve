import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { ChoiceTile } from '@/components/ui/choice-tile'
import { api } from '@/shared/api/client'
import { startSession } from '@/shared/api/session'
import { AuthLayout, AuthLink } from './auth-layout'
import { FieldError, FormAlert, PasswordField, TextField } from './form-fields'
import { safeReturnTo } from './homes'
import { PASSWORD_MIN_LENGTH, type SignupRole, type SignupValues, signupSchema } from './schemas'
import { applyProblem, NETWORK_ERROR } from './server-errors'

const ROLE_OPTIONS: { value: SignupRole; title: string }[] = [
  { value: 'CUSTOMER', title: 'I need work done' },
  { value: 'PROVIDER', title: 'I’m a pro' },
]

/** `?as=pro` (or the Become a pro route) preselects the pro option. */
export function SignupPage({ defaultRole }: { defaultRole?: SignupRole }) {
  const [params] = useSearchParams()
  const returnTo = safeReturnTo(params.get('returnTo'))
  const initialRole = defaultRole ?? (params.get('as') === 'pro' ? 'PROVIDER' : 'CUSTOMER')
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { role: initialRole, displayName: '', email: '', password: '' },
  })
  const role = useWatch({ control, name: 'role' })

  async function onSubmit(values: SignupValues) {
    setFormError(null)
    try {
      const { data, error } = await api.POST('/api/v1/auth/register', { body: values })
      // On success the GuestOnly guard sends the new account to its home.
      if (data) startSession(data)
      else setFormError(applyProblem(error, ['role', 'displayName', 'email', 'password'], setError))
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  const loginHref = returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login'

  return (
    <AuthLayout>
      <title>{role === 'PROVIDER' ? 'Become a pro | SnapServe' : 'Sign up | SnapServe'}</title>
      <h1 className="font-bold text-headline">Create your account</h1>

      <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-8 grid gap-5">
        {formError ? <FormAlert>{formError}</FormAlert> : null}

        <fieldset aria-describedby={errors.role ? 'signup-role-error' : undefined}>
          <legend className="mb-2 font-medium text-sm">I’m signing up as</legend>
          <div className="grid grid-cols-2 gap-3">
            {ROLE_OPTIONS.map((option) => (
              <ChoiceTile
                key={option.value}
                type="radio"
                value={option.value}
                checked={role === option.value}
                {...register('role')}
              >
                {option.title}
              </ChoiceTile>
            ))}
          </div>
          {errors.role?.message ? (
            <div className="mt-2">
              <FieldError id="signup-role-error">{errors.role.message}</FieldError>
            </div>
          ) : null}
        </fieldset>

        <TextField
          id="signup-name"
          label="Your name"
          autoComplete="name"
          hint={role === 'PROVIDER' ? 'Customers see this on your profile.' : undefined}
          error={errors.displayName?.message}
          {...register('displayName')}
        />
        <TextField
          id="signup-email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <PasswordField
          id="signup-password"
          label="Password"
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          error={errors.password?.message}
          {...register('password')}
        />

        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1 w-full">
          {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {isSubmitting
            ? 'Creating your account…'
            : role === 'PROVIDER'
              ? 'Create pro account'
              : 'Create account'}
        </Button>
      </form>

      <p className="mt-8 text-muted-foreground">
        Already have an account? <AuthLink to={loginHref}>Log in</AuthLink>
      </p>
    </AuthLayout>
  )
}
