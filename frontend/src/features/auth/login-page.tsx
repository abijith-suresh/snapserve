import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { api } from '@/shared/api/client'
import { startSession, useSession } from '@/shared/api/session'
import { FormAlert, PasswordField, TextField } from './form-fields'
import { safeReturnTo } from './homes'
import { type LoginValues, loginSchema } from './schemas'
import { applyProblem, NETWORK_ERROR, throttledMessage } from './server-errors'

export function LoginPage() {
  const [params] = useSearchParams()
  const returnTo = safeReturnTo(params.get('returnTo'))
  const session = useSession()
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

        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1 w-full">
          {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {isSubmitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <p className="mt-8 text-muted-foreground">
        New to SnapServe?{' '}
        <Link
          to={signupHref}
          className="rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Create an account
        </Link>
      </p>
    </AuthLayout>
  )
}

/** The narrow, left-aligned column both auth pages start from. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-20">
      <div className="max-w-md">{children}</div>
    </div>
  )
}
