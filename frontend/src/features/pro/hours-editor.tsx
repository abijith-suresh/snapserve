import { zodResolver } from '@hookform/resolvers/zod'
import { ChevronDown, Copy, Loader2, Plus, X } from 'lucide-react'
import { type ComponentProps, type ReactNode, useState } from 'react'
import { type UseFormReturn, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FieldError, FormAlert } from '@/features/auth/form-fields'
import { NETWORK_ERROR } from '@/features/auth/server-errors'
import { useUnsavedChanges } from '@/features/settings/unsaved-changes'
import { cn } from '@/lib/utils'
import { isProblem } from '@/shared/api/client'
import type { WorkingHours, WorkingHoursRequest } from './api'
import {
  DAYS,
  formatTime,
  MAX_RANGES_PER_DAY,
  minutesOf,
  nextRange,
  type RequestSource,
  TIMES,
  toRequest,
  type WeekValues,
  weekSchema,
} from './hours'

const START_TIMES = TIMES.slice(0, -1)
const END_TIMES = TIMES.slice(1)

type SaveResult = { data?: WorkingHours; error?: unknown }

interface HoursEditorProps {
  idPrefix: string
  initial: WeekValues
  save: (body: WorkingHoursRequest) => Promise<SaveResult>
  onSaved: (hours: WorkingHours) => void
  submitLabel: string
  submittingLabel: string
  /**
   * Settings keep Save disabled until something changed and ask before unsaved hours are left;
   * onboarding saves the suggestion as is.
   */
  inSettings?: boolean
  /** Shown beside the submit button, such as Back. */
  secondaryAction?: ReactNode
}

/**
 * The weekly hours editor: a line per day with a switch, one or more time ranges, and a way to copy
 * a day's hours to others. Times are native selects, so phones get their own picker.
 */
export function HoursEditor({
  idPrefix,
  initial,
  save,
  onSaved,
  submitLabel,
  submittingLabel,
  inSettings = false,
  secondaryAction,
}: HoursEditorProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<WeekValues>({ resolver: zodResolver(weekSchema), defaultValues: initial })
  const {
    handleSubmit,
    setError,
    control,
    reset,
    formState: { isSubmitting, isDirty },
  } = form
  const days = useWatch({ control, name: 'days' })
  const workingDays = days.filter((day) => day.enabled).length
  const unsaved = useUnsavedChanges(inSettings && isDirty)

  async function onSubmit(values: WeekValues) {
    setFormError(null)
    const { body, sources } = toRequest(values)
    try {
      const { data, error } = await save(body)
      if (data) {
        reset(values)
        onSaved(data)
        return
      }
      setFormError(showServerErrors(error, sources, setError))
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    // Its days lay out by the room they have: set-up is narrower than settings.
    <form noValidate onSubmit={handleSubmit(onSubmit)} className="@container grid gap-5">
      {unsaved.dialog}
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      {workingDays === 0 ? (
        <p
          role="status"
          className="rounded-lg bg-signal-soft px-4 py-3 text-signal-foreground text-sm"
        >
          No working days are switched on. Customers can’t book you until you add some hours.
        </p>
      ) : null}

      <ul className="divide-y border-y">
        {DAYS.map((day, index) => (
          <DayCard key={day.number} idPrefix={idPrefix} index={index} form={form} />
        ))}
      </ul>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
        {secondaryAction}
        <Button
          type="submit"
          size={inSettings ? 'default' : 'lg'}
          disabled={isSubmitting || (inSettings && !isDirty)}
          className={cn(!inSettings && 'sm:ml-auto')}
        >
          {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
      </div>
    </form>
  )
}

function DayCard({
  idPrefix,
  index,
  form,
}: {
  idPrefix: string
  index: number
  form: UseFormReturn<WeekValues>
}) {
  const { control, register, setValue, getValues, formState } = form
  const day = DAYS[index]
  const { fields, append, remove } = useFieldArray({ control, name: `days.${index}.ranges` })
  const enabled = useWatch({ control, name: `days.${index}.enabled` })
  const dayErrors = formState.errors.days?.[index]?.ranges
  const headingId = `${idPrefix}-day-${index}`
  if (!day) return null

  function toggle() {
    setValue(`days.${index}.enabled`, !enabled, { shouldDirty: true })
  }

  function copyTo(targets: number[], where: string) {
    const source = getValues(`days.${index}`)
    for (const target of targets) {
      if (target === index) continue
      setValue(
        `days.${target}`,
        { enabled: source.enabled, ranges: source.ranges.map((range) => ({ ...range })) },
        { shouldDirty: true }
      )
    }
    toast.success(`Copied ${day?.name}’s hours to ${where}`)
  }

  return (
    <li
      aria-labelledby={headingId}
      className="grid @xl:grid-cols-[9.5rem_minmax(0,1fr)_auto] grid-cols-[minmax(0,1fr)_auto] items-start @xl:gap-x-3 gap-x-2 gap-y-2 py-2"
    >
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={toggle}
        className="flex min-h-11 min-w-0 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span
          aria-hidden="true"
          className={cn(
            'relative h-6 w-11 shrink-0 rounded-full border transition-colors',
            enabled ? 'border-primary bg-primary' : 'border-input bg-muted'
          )}
        >
          <span
            className={cn(
              'absolute top-0.5 left-0.5 size-4.5 rounded-full bg-background shadow-sm transition-transform',
              enabled && 'translate-x-5'
            )}
          />
        </span>
        <span id={headingId} className={cn('font-semibold', !enabled && 'text-muted-foreground')}>
          {day.name}
        </span>
      </button>

      {enabled ? (
        <div className="@xl:order-none order-last @xl:col-span-1 col-span-2 flex flex-wrap gap-x-4 gap-y-2">
          {fields.map((field, rangeIndex) => {
            const name = `days.${index}.ranges.${rangeIndex}` as const
            const label = `${day.name}, range ${rangeIndex + 1}`
            const message = dayErrors?.[rangeIndex]?.end?.message
            const errorId = `${idPrefix}-day-${index}-range-${rangeIndex}-error`
            const start = register(`${name}.start`)
            const end = register(`${name}.end`)
            return (
              <div key={field.id} className="w-full sm:w-auto">
                <div className="flex items-center gap-1.5">
                  <TimeSelect
                    label={`${label}, starts at`}
                    times={START_TIMES}
                    {...start}
                    onChange={(event) => {
                      void start.onChange(event)
                      // Keep the range valid: push the end past a start that moved beyond it.
                      const current = getValues(`${name}.end`)
                      if (minutesOf(current) <= minutesOf(event.target.value)) {
                        const bumped = Math.min(minutesOf(event.target.value) + 60, 23 * 60 + 30)
                        setValue(`${name}.end`, TIMES[bumped / 30] ?? current, {
                          shouldDirty: true,
                        })
                      }
                    }}
                  />
                  <span aria-hidden="true" className="text-muted-foreground text-sm">
                    to
                  </span>
                  <TimeSelect
                    label={`${label}, ends at`}
                    times={END_TIMES}
                    invalid={message !== undefined}
                    describedBy={message ? errorId : undefined}
                    {...end}
                  />
                  {fields.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="pointer-coarse:size-11 size-9 shrink-0 text-muted-foreground"
                      aria-label={`Remove ${label.toLowerCase()}`}
                      onClick={() => remove(rangeIndex)}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
                {message ? (
                  <div className="mt-1.5">
                    <FieldError id={errorId}>{message}</FieldError>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="self-center @xl:justify-self-start justify-self-end pr-2 text-muted-foreground text-sm">
          Day off
        </p>
      )}

      {enabled ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            disabled={fields.length >= MAX_RANGES_PER_DAY}
            aria-label={`Add hours on ${day.name}`}
            title="Add hours"
            onClick={() => append(nextRange(getValues(`days.${index}.ranges`)))}
          >
            <Plus aria-hidden="true" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label={`Copy ${day.name}’s hours to`}
                title="Copy to other days"
              >
                <Copy aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => copyTo([0, 1, 2, 3, 4], 'Monday to Friday')}>
                Copy to Monday–Friday
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => copyTo([0, 1, 2, 3, 4, 5, 6], 'every day')}>
                Copy to every day
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </li>
  )
}

interface TimeSelectProps extends Omit<ComponentProps<'select'>, 'children'> {
  label: string
  times: string[]
  invalid?: boolean
  describedBy?: string
}

function TimeSelect({ label, times, invalid, describedBy, ref, ...props }: TimeSelectProps) {
  return (
    <div className="relative min-w-0 flex-1 sm:w-[6.25rem] sm:flex-none">
      <select
        ref={ref}
        aria-label={label}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'h-11 w-full appearance-none rounded-lg border border-input bg-card pr-7 pl-2.5 text-base shadow-xs outline-none transition-[color,box-shadow] md:text-sm',
          'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
          'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40'
        )}
        {...props}
      >
        {times.map((time) => (
          <option key={time} value={time}>
            {formatTime(time)}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

/** Puts the API's per-range errors on the rows they came from; returns the form-level message. */
function showServerErrors(
  problem: unknown,
  sources: RequestSource[],
  setError: UseFormReturn<WeekValues>['setError']
): string {
  if (!isProblem(problem)) return 'Something went wrong on our side. Try again in a moment.'
  let first = true
  for (const [key, message] of Object.entries(problem.fieldErrors ?? {})) {
    const match = /^intervals\[(\d+)\]$/.exec(key)
    const source = match ? sources[Number(match[1])] : undefined
    if (!source) continue
    setError(
      `days.${source.day}.ranges.${source.range}.end`,
      { type: 'server', message },
      { shouldFocus: first }
    )
    first = false
  }
  return first ? problem.detail : 'Some of your hours need fixing. Check the highlighted days.'
}
