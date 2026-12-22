import { zodResolver } from '@hookform/resolvers/zod'
import { Link2Off, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { api, logout } from '@/shared/api/client'
import { endSession } from '@/shared/api/session'
import { AuthLayout, AuthLink } from './auth-layout'
import { FormAlert, PasswordField } from './form-fields'
import {
  ACCESS_TOKEN_MINUTES,
  PASSWORD_MIN_LENGTH,
  type ResetPasswordValues,
  resetPasswordSchema,
} from './schemas'
import { applyProblem, NETWORK_ERROR } from './server-errors'

function tokenIn(hash: string): string | null {
  return new URLSearchParams(hash.slice(1)).get('token') || null
}

/**
 * Where the emailed link lands. The token arrives in the URL fragment, which browsers never send
 * to a server, and is taken out of the address bar once read. It is kept only in memory, so after
 * a reload the person opens the link from their email again.
 */
export function ResetPasswordPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [token, setToken] = useState(() => tokenIn(location.hash))
  const [linkDead, setLinkDead] = useState(false)

  useEffect(() => {
    if (!location.hash) return
    // A second link opened on top of this page replaces the first.
    const next = tokenIn(location.hash)
    if (next) {
      setToken(next)
      setLinkDead(false)
    }
    void navigate({ search: location.search }, { replace: true })
  }, [location.hash, location.search, navigate])

  return (
    <AuthLayout>
      <title>Reset password | SnapServe</title>
      {linkDead ? (
        <DeadLink title="This link no longer works" focus>
          Reset links work once, for 30 minutes, and a newer one replaces them.
        </DeadLink>
      ) : token ? (
        <NewPasswordForm key={token} token={token} onDeadLink={() => setLinkDead(true)} />
      ) : (
        <DeadLink title="Open the link from your email">
          This page needs the link we emailed you. Open it again from the message, or ask for a new
          one.
        </DeadLink>
      )}
    </AuthLayout>
  )
}

function NewPasswordForm({ token, onDeadLink }: { token: string; onDeadLink: () => void }) {
  const navigate = useNavigate()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  })

  async function onSubmit({ newPassword }: ResetPasswordValues) {
    setFormError(null)
    try {
      const { error, response } = await api.POST('/api/v1/auth/reset-password', {
        body: { token, newPassword },
      })
      if (response.ok) {
        // The reset ended the account's sessions; end this browser's too, whoever it was. If the
        // server can't be told, forget the session here anyway: left in place, the login page
        // would send the person to their home and they'd never see that it worked.
        await logout().catch(() => endSession({ loggedOut: true }))
        await navigate('/login', { replace: true, state: { passwordReset: true } })
      } else if (response.status === 410) onDeadLink()
      else setFormError(applyProblem(error, ['newPassword'], setError))
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <>
      <h1 className="font-bold text-headline">Choose a new password</h1>
      <p className="mt-3 text-lead text-muted-foreground">
        Then log in with it. Other devices are logged out within {ACCESS_TOKEN_MINUTES} minutes.
      </p>
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-8 grid gap-5">
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <PasswordField
          id="reset-password"
          label="New password"
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short phrase is easy to remember.`}
          error={errors.newPassword?.message}
          {...register('newPassword')}
        />
        <PasswordField
          id="reset-confirm"
          label="New password again"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <Button type="submit" size="lg" disabled={isSubmitting} className="mt-1 w-full">
          {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {isSubmitting ? 'Saving…' : 'Save new password'}
        </Button>
      </form>
    </>
  )
}

/** No usable link: say why, and offer a fresh one. */
function DeadLink({
  title,
  focus = false,
  children,
}: {
  title: string
  /** Set when this replaces a form the person was using. */
  focus?: boolean
  children: string
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (focus) heading.current?.focus()
  }, [focus])

  return (
    <>
      <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-signal-soft text-signal-foreground">
        <Link2Off aria-hidden="true" className="size-7" strokeWidth={1.75} />
      </span>
      <h1 ref={heading} tabIndex={-1} className="font-bold text-headline outline-none">
        {title}
      </h1>
      <p className="mt-3 text-lead text-muted-foreground">{children}</p>
      <Button asChild size="lg" className="mt-8">
        <Link to="/forgot-password">Ask for a new link</Link>
      </Button>
      <p className="mt-8 text-muted-foreground">
        Remembered your password? <AuthLink to="/login">Log in</AuthLink>
      </p>
    </>
  )
}
