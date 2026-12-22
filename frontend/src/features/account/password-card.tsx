import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FormAlert, PasswordField } from '@/features/auth/form-fields'
import { ACCESS_TOKEN_MINUTES } from '@/features/auth/schemas'
import { applyProblem, NETWORK_ERROR, throttledMessage } from '@/features/auth/server-errors'
import { startSession } from '@/shared/api/session'
import { changePassword } from './api'
import { PASSWORD_FIELDS, type PasswordValues, passwordSchema } from './schemas'

const EMPTY: PasswordValues = { currentPassword: '', newPassword: '', confirmPassword: '' }

/** Changing the password ends every other device's session; this one gets a fresh one. */
export function PasswordCard() {
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: EMPTY })

  async function onSubmit(values: PasswordValues) {
    setFormError(null)
    try {
      const { data, error, response } = await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      if (!data) {
        setFormError(
          response.status === 429
            ? throttledMessage(response)
            : applyProblem(error, PASSWORD_FIELDS, setError)
        )
        return
      }
      // The old access token is dead along with the old session; carry on with the new one.
      startSession(data)
      reset(EMPTY)
      toast.success(
        `Password changed. Other devices are logged out within ${ACCESS_TOKEN_MINUTES} minutes.`
      )
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Password
        </CardTitle>
        <CardDescription>
          You’ll stay logged in here. Other devices are logged out within {ACCESS_TOKEN_MINUTES}{' '}
          minutes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <PasswordField
            id="account-current-password"
            label="Current password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...register('currentPassword')}
          />
          <PasswordField
            id="account-new-password"
            label="New password"
            autoComplete="new-password"
            hint={errors.newPassword ? undefined : 'At least 10 characters.'}
            error={errors.newPassword?.message}
            {...register('newPassword')}
          />
          <PasswordField
            id="account-confirm-password"
            label="Confirm new password"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          <div className="flex">
            <Button type="submit" disabled={isSubmitting} className="w-full sm:ml-auto sm:w-auto">
              {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {isSubmitting ? 'Changing…' : 'Change password'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
