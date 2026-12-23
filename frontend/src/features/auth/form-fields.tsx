import { ChevronDown, CircleAlert, Eye, EyeOff } from 'lucide-react'
import { type ComponentProps, type ReactNode, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

interface FieldProps {
  id: string
  label: string
  hint?: ReactNode
  error?: string
  /**
   * Announce the error as soon as it appears. For errors that arrive without a form submit moving
   * focus to the field, such as a server answer about this choice.
   */
  announceError?: boolean
  /** How much of a limited field is used; shares a line with the hint. */
  counter?: { length: number; max: number }
}

/** The attributes a field's control needs to be read with its label, hint, counter and error. */
interface ControlAria {
  id: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
}

/**
 * Label, control, then what is said under it, with the same spacing in every form: 8px under the
 * label, 6px above the error and the hint. The hint and the counter share one line.
 */
function Field({
  id,
  label,
  hint,
  error,
  announceError = false,
  counter,
  className,
  children,
}: FieldProps & { className?: string; children: (aria: ControlAria) => ReactNode }) {
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const countId = counter ? `${id}-count` : undefined
  const describedBy = [errorId, hintId, countId].filter(Boolean).join(' ') || undefined

  return (
    // Held to the top, so a field beside a taller one keeps its own spacing.
    <div className={cn('grid content-start gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="grid gap-1.5">
        {children({
          id,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy,
        })}
        {error ? (
          <FieldError id={errorId} role={announceError ? 'alert' : undefined}>
            {error}
          </FieldError>
        ) : null}
        {hint || counter ? (
          <div className="flex items-baseline justify-between gap-4 text-muted-foreground text-sm">
            {hint ? <p id={hintId}>{hint}</p> : null}
            {counter ? (
              <p id={countId} className="ml-auto shrink-0 text-xs tabular-nums">
                {counter.length} / {counter.max}
                <span className="sr-only"> characters used</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'id'>, FieldProps {
  /** Rendered after the input, inside its positioning box (e.g. a reveal button). */
  adornment?: ReactNode
  /** A short unit shown inside the input's start, such as a currency sign. */
  prefix?: string
}

/** A one-line field. */
export function TextField({
  id,
  label,
  hint,
  error,
  announceError,
  counter,
  adornment,
  prefix,
  className,
  ...props
}: TextFieldProps) {
  return (
    <Field {...{ id, label, hint, error, announceError, counter, className }}>
      {(aria) => (
        <div className="relative">
          {prefix ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center font-medium text-muted-foreground"
            >
              {prefix}
            </span>
          ) : null}
          <Input
            {...aria}
            className={cn('h-11', adornment ? 'pr-12' : undefined, prefix ? 'pl-8' : undefined)}
            {...props}
          />
          {adornment}
        </div>
      )}
    </Field>
  )
}

interface TextAreaFieldProps extends Omit<ComponentProps<'textarea'>, 'id'>, FieldProps {
  /** Classes for the text box itself; `className` places the whole field. */
  boxClassName?: string
}

/** A multi-line TextField. */
export function TextAreaField({
  id,
  label,
  hint,
  error,
  announceError,
  counter,
  className,
  boxClassName,
  ...props
}: TextAreaFieldProps) {
  return (
    <Field {...{ id, label, hint, error, announceError, counter, className }}>
      {(aria) => (
        <textarea
          {...aria}
          className={cn(
            'min-h-28 w-full resize-y rounded-lg border border-input bg-card px-3 py-2.5 text-base leading-relaxed shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground md:text-sm',
            'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
            'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40',
            boxClassName
          )}
          {...props}
        />
      )}
    </Field>
  )
}

interface SelectFieldProps extends Omit<ComponentProps<'select'>, 'id'>, FieldProps {}

/**
 * A native select styled like the inputs. Native on purpose: it gets the platform's picker on
 * phones and needs no extra script.
 */
export function SelectField({
  id,
  label,
  hint,
  error,
  announceError,
  counter,
  className,
  children,
  ...props
}: SelectFieldProps) {
  return (
    <Field {...{ id, label, hint, error, announceError, counter, className }}>
      {(aria) => (
        <div className="relative">
          <select
            {...aria}
            className={cn(
              'h-11 w-full appearance-none rounded-lg border border-input bg-card pr-10 pl-3 text-base shadow-xs outline-none transition-[color,box-shadow] md:text-sm',
              'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
              'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40'
            )}
            {...props}
          >
            {children}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
        </div>
      )}
    </Field>
  )
}

export function FieldError({
  id,
  role,
  children,
}: {
  id?: string
  role?: 'alert'
  children: ReactNode
}) {
  return (
    <p
      id={id}
      role={role}
      className="flex items-start gap-1.5 font-medium text-destructive text-sm"
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

/** A password input with a button to show what was typed. */
export function PasswordField(props: Omit<TextFieldProps, 'type' | 'adornment'>) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye

  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      adornment={
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Icon aria-hidden="true" className="size-4" />
        </button>
      }
    />
  )
}

/** A problem with the whole form rather than one field. Announced when it appears. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm"
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
      <p>{children}</p>
    </div>
  )
}
