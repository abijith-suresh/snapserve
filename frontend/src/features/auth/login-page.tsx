import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useLocation, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { api } from '@/shared/api/client'
import { startSession, useSession } from '@/shared/api/session'
import { AuthLayout, AuthLink } from './auth-layout'
import { FormAlert, PasswordField, TextField } from './form-fields'
import { safeReturnTo } from './homes'
import { type LoginValues, loginSchema } from './schemas'
import { applyProblem, NETWORK_ERROR, throttledMessage } from './server-errors'

export function LoginPage() {
  const [params] = useSearchParams()
  const returnTo = safeReturnTo(params.get('returnTo'))
  const session = useSession()
  const { state } = useLocation()
  const passwordReset = (state as { passwordReset?: boolean } | null)?.passwordReset === true
  const expired = session.status === 'anonymous' && session.reason === 'expired'
  const [formError, setFormError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  async function onSubmit(values: LoginValues) {
    setFormError(null)
    try {
      const { data, error, response } = await api.POST('/api/v1/auth/login', { body: values })
      // On success the GuestOnly guard sends the person on to returnTo or their home.
      if (data) startSession(data)
      else if (response.status === 429) setFormError(throttledMessage(response))
      else setFormError(applyProblem(error, ['email', 'password'], setError))
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  const signupHref = returnTo ? `/signup?returnTo=${encodeURIComponent(returnTo)}` : '/signup'

  return (
    <AuthLayout>
      <title>Log in | SnapServe</title>
      <h1 className="font-bold text-headline">Log in</h1>
      <p className="mt-3 text-lead text-muted-foreground">
        {returnTo ? 'Log in to carry on where you were.' : 'Welcome back to SnapServe.'}
      </p>

      <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-8 grid gap-5">
        {expired && !formError ? (
          <p
            role="status"
            className="rounded-lg bg-signal-soft px-4 py-3 text-signal-foreground text-sm"
          >
            Your session ended. Log in again to continue.
          </p>
        ) : null}
        {passwordReset && !formError ? (
          <p role="status" className="rounded-lg bg-success-soft px-4 py-3 text-sm text-success">
            Your password is changed. Log in with the new one.
          </p>
        ) : null}
        {formError ? <FormAlert>{formError}</FormAlert> : null}

        <TextField
          id="login-email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <PasswordField
          id="login-password"
          label="Password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...register('password')}
        />
        <p className="-mt-2 text-right text-sm">
          <AuthLink to="/forgot-password">Forgot password?</AuthLink>
        </p>

        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1 w-full">
          {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {isSubmitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <p className="mt-8 text-muted-foreground">
        New to SnapServe? <AuthLink to={signupHref}>Create an account</AuthLink>
      </p>
    </AuthLayout>
  )
}
