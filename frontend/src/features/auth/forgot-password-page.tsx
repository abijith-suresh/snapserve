import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, MailCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { api } from '@/shared/api/client'
import { AuthLayout, AuthLink } from './auth-layout'
import { FormAlert, TextField } from './form-fields'
import { type ForgotPasswordValues, forgotPasswordSchema } from './schemas'
import { applyProblem, NETWORK_ERROR, throttledMessage } from './server-errors'

/**
 * Asks for a reset link. The answer is the same whether or not the address has an account, and the
 * page keeps it that way.
 */
export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const sentHeading = useRef<HTMLHeadingElement>(null)

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })

  // The form is gone once sent, so move focus to what replaced it.
  useEffect(() => {
    if (sentTo) sentHeading.current?.focus()
  }, [sentTo])

  async function onSubmit(values: ForgotPasswordValues) {
    setFormError(null)
    try {
      const { error, response } = await api.POST('/api/v1/auth/forgot-password', { body: values })
      if (response.ok) setSentTo(values.email)
      else if (response.status === 429) setFormError(throttledMessage(response))
      else setFormError(applyProblem(error, ['email'], setError))
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <AuthLayout>
      <title>Forgot password | SnapServe</title>
      {sentTo ? (
        <>
          <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground">
            <MailCheck aria-hidden="true" className="size-7" strokeWidth={1.75} />
          </span>
          <h1 ref={sentHeading} tabIndex={-1} className="font-bold text-headline outline-none">
            Check your email
          </h1>
          <p className="mt-3 text-lead text-muted-foreground">
            If there’s an account for{' '}
            <span className="wrap-anywhere text-foreground">{sentTo}</span>, we’ve sent a link to
            choose a new password.
          </p>
          <p className="mt-4 text-muted-foreground">
            It works once, for 30 minutes. Nothing there after a few minutes? Look in your spam
            folder, or check the address.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/login">Back to log in</Link>
            </Button>
            <Button
              type="button"
              size="lg"
              variant="outline"
              onClick={() => {
                reset()
                setSentTo(null)
              }}
            >
              Use a different email
            </Button>
          </div>
        </>
      ) : (
        <>
          <h1 className="font-bold text-headline">Forgot your password?</h1>
          <p className="mt-3 text-lead text-muted-foreground">
            Enter your email and we’ll send you a link to choose a new one.
          </p>
          <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-8 grid gap-5">
            {formError ? <FormAlert>{formError}</FormAlert> : null}
            <TextField
              id="forgot-email"
              label="Email"
              type="email"
              autoComplete="email"
              inputMode="email"
              error={errors.email?.message}
              {...register('email')}
            />
            <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1 w-full">
              {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {isSubmitting ? 'Sending…' : 'Send reset link'}
            </Button>
          </form>
          <p className="mt-8 text-muted-foreground">
            Remembered it? <AuthLink to="/login">Log in</AuthLink>
          </p>
        </>
      )}
    </AuthLayout>
  )
}
