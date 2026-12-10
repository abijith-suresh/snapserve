import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FormAlert, TextField } from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { proKeys } from '@/features/pro/api'
import { type Account, updateSessionAccount } from '@/shared/api/session'
import { updateMe } from './api'
import { DETAILS_FIELDS, type DetailsValues, detailsSchema } from './schemas'

/** Name and phone, for every role. A pro's headline, bio and cities live on their profile page. */
export function DetailsCard({ account }: { account: Account }) {
  const queryClient = useQueryClient()
  const isPro = account.role === 'PROVIDER'
  const schema = useMemo(() => detailsSchema({ phoneRequired: isPro }), [isPro])
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<DetailsValues>({
    resolver: zodResolver(schema),
    defaultValues: { displayName: account.displayName, phone: account.phone ?? '' },
  })

  async function onSubmit(values: DetailsValues) {
    setFormError(null)
    try {
      const { data, error } = await updateMe({
        displayName: values.displayName.trim(),
        phone: values.phone.trim() || null,
      })
      if (!data) {
        setFormError(applyProblem(error, DETAILS_FIELDS, setError))
        return
      }
      updateSessionAccount({ displayName: data.displayName, phone: data.phone ?? undefined })
      if (isPro) void queryClient.invalidateQueries({ queryKey: proKeys.profile(account.id) })
      reset({ displayName: data.displayName, phone: data.phone ?? '' })
      toast.success('Details saved')
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Your details
        </CardTitle>
        <CardDescription>
          {isPro
            ? 'Customers reach you on this number once you accept their booking.'
            : 'Pros see your name and phone once they accept your booking.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <TextField
            id="account-name"
            label="Name"
            autoComplete="name"
            error={errors.displayName?.message}
            {...register('displayName')}
          />
          <TextField
            id="account-phone"
            label="Phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            hint={isPro ? undefined : 'Optional.'}
            error={errors.phone?.message}
            {...register('phone')}
          />
          <div className="grid gap-1.5">
            <p className="font-medium text-sm leading-none">Email</p>
            <p className="break-all text-base">{account.email}</p>
            <p className="text-muted-foreground text-sm">
              This is how you log in. It can’t be changed yet.
            </p>
          </div>
          <div className="flex">
            <Button
              type="submit"
              disabled={isSubmitting || !isDirty}
              className="w-full sm:ml-auto sm:w-auto"
            >
              {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {isSubmitting ? 'Saving…' : 'Save details'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
