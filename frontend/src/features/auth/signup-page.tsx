import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Hammer, House, Loader2, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { type UseFormRegisterReturn, useForm, useWatch } from 'react-hook-form'
import { Link, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { api } from '@/shared/api/client'
import { startSession } from '@/shared/api/session'
import { FieldError, FormAlert, PasswordField, TextField } from './form-fields'
import { safeReturnTo } from './homes'
import { PASSWORD_MIN_LENGTH, type SignupRole, type SignupValues, signupSchema } from './schemas'
import { applyProblem, NETWORK_ERROR } from './server-errors'

interface RoleOption {
  value: SignupRole
  icon: LucideIcon
  title: string
  body: string
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    value: 'CUSTOMER',
    icon: House,
    title: 'I need work done',
    body: 'Find a pro and request a time.',
  },
  {
    value: 'PROVIDER',
    icon: Hammer,
    title: 'I’m a pro',
    body: 'List your services and get booked.',
  },
]

const NEXT_STEPS: Record<SignupRole, { heading: string; steps: string[] }> = {
  CUSTOMER: {
    heading: 'After you sign up',
    steps: [
      'Find a pro by service and city.',
      'Pick an offering and one of their open times.',
      'The pro accepts, and the booking shows in Your bookings.',
    ],
  },
  PROVIDER: {
    heading: 'After you sign up',
    steps: [
      'Set up your profile and the cities you work in.',
      'List your services at a fixed price or an hourly rate.',
      'Choose your working hours, then accept the requests you want.',
    ],
  },
}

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
  const next = NEXT_STEPS[role]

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
    <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-12 sm:px-8 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-20 lg:py-20">
      <div>
        <title>{role === 'PROVIDER' ? 'Become a pro | SnapServe' : 'Sign up | SnapServe'}</title>
        <h1 className="font-bold text-headline">Create your account</h1>
        <p className="mt-3 text-lead text-muted-foreground">
          One account, one role. Choose how you’ll use SnapServe.
        </p>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="mt-8 grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}

          <fieldset aria-describedby={errors.role ? 'signup-role-error' : undefined}>
            <legend className="mb-3 font-medium text-sm">I’m signing up as</legend>
            <div className="grid grid-cols-2 gap-3">
              {ROLE_OPTIONS.map((option) => (
                <RoleChoice
                  key={option.value}
                  option={option}
                  checked={role === option.value}
                  {...register('role')}
                />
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
            hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short phrase is easy to remember.`}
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
          Already have an account?{' '}
          <Link
            to={loginHref}
            className="rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            Log in
          </Link>
        </p>
      </div>

      <aside
        aria-labelledby="signup-next-heading"
        className="hidden self-start rounded-2xl bg-muted/70 p-8 lg:mt-24 lg:block xl:p-10"
      >
        <h2 id="signup-next-heading" className="font-semibold text-title">
          {next.heading}
        </h2>
        <ol className="mt-6 grid gap-5">
          {next.steps.map((step, index) => (
            <li key={step} className="flex gap-4">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-card font-semibold text-primary text-sm tabular-nums shadow-xs"
              >
                {index + 1}
              </span>
              <span className="pt-1 leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  )
}

type RoleChoiceProps = {
  option: RoleOption
  checked: boolean
} & UseFormRegisterReturn<'role'>

/** A radio drawn as a choosable slip; the native input keeps keyboard and screen reader behaviour. */
function RoleChoice({ option, checked, ...field }: RoleChoiceProps) {
  const Icon = option.icon
  return (
    <label
      className={cn(
        'relative flex cursor-pointer flex-col rounded-xl border bg-card p-4 shadow-xs transition-[border-color,background-color,box-shadow] hover:border-foreground/40',
        'has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
        checked && 'border-primary bg-accent shadow-none hover:border-primary'
      )}
    >
      <input type="radio" value={option.value} className="sr-only" {...field} />
      <span className="flex items-center justify-between">
        <Icon
          aria-hidden="true"
          className={cn('size-6', checked ? 'text-accent-foreground' : 'text-muted-foreground')}
          strokeWidth={1.75}
        />
        <span
          aria-hidden="true"
          className={cn(
            'grid size-5 place-items-center rounded-full border border-input',
            checked && 'border-primary bg-primary text-primary-foreground'
          )}
        >
          {checked ? <Check className="size-3" strokeWidth={3} /> : null}
        </span>
      </span>
      <span
        className={cn(
          'mt-4 font-semibold leading-tight',
          checked ? 'text-accent-foreground' : undefined
        )}
      >
        {option.title}
      </span>
      <span className="mt-1 text-muted-foreground text-sm leading-snug">{option.body}</span>
    </label>
  )
}
