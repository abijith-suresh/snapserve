import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Clock, IndianRupee, Loader2, type LucideIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { type UseFormRegisterReturn, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  FieldError,
  FormAlert,
  SelectField,
  TextAreaField,
  TextField,
} from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { categoryIcon } from '@/features/catalog/categories'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import {
  type Category,
  type CreateOfferingRequest,
  type Offering,
  useCategories,
  useRefreshCatalogOnRejection,
} from './api'
import { DURATION_OPTIONS, formatDuration } from './format'
import { OfferingPreview } from './offering-preview'
import { OFFERING_FIELDS, type OfferingValues, offeringSchema, toOfferingRequest } from './schemas'

/** Matches Tailwind's lg breakpoint, where the preview moves beside the form. */
const WIDE = '(min-width: 64rem)'

type SaveResult = { data?: Offering; error?: unknown }

interface OfferingFormProps {
  idPrefix: string
  defaultValues: OfferingValues
  /** Sends the request; field errors in a problem+json answer land on the matching fields. */
  save: (body: CreateOfferingRequest) => Promise<SaveResult>
  onSaved: (offering: Offering) => void
  submitLabel: string
  submittingLabel: string
  /** Shown beside the submit button, such as Back or Cancel. */
  secondaryAction?: ReactNode
  proName: string
  cityNames: string[]
  /**
   * The category the service is in now. Shown even if it has been retired, so the editor doesn't
   * silently lose it; the API asks for a listed one again only when the service is resumed.
   */
  currentCategory?: Category
}

/** Create or edit a service, with a live preview of how it will read to customers. */
export function OfferingForm({
  idPrefix,
  defaultValues,
  save,
  onSaved,
  submitLabel,
  submittingLabel,
  secondaryAction,
  proName,
  cityNames,
  currentCategory,
}: OfferingFormProps) {
  const categories = useCategories()
  const refreshCatalog = useRefreshCatalogOnRejection()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<OfferingValues>({ resolver: zodResolver(offeringSchema), defaultValues })
  const values = useWatch({ control }) as OfferingValues
  const fixed = values.pricingType === 'FIXED'
  const retired =
    currentCategory && categories.data?.every((item) => item.id !== currentCategory.id)
      ? currentCategory
      : undefined
  const choices = categories.data && retired ? [...categories.data, retired] : categories.data
  const category = choices?.find((item) => item.id === values.categoryId)
  const wide = useMediaQuery(WIDE)

  async function onSubmit(form: OfferingValues) {
    setFormError(null)
    try {
      const { data, error } = await save(toOfferingRequest(form))
      if (data) onSaved(data)
      else {
        refreshCatalog(error)
        setFormError(applyProblem(error, OFFERING_FIELDS, setError))
      }
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  const preview = (
    <OfferingPreview values={values} category={category} proName={proName} cityNames={cityNames} />
  )

  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSubmit)}
      className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-14"
    >
      <div className="grid min-w-0 content-start gap-6">
        {formError ? <FormAlert>{formError}</FormAlert> : null}

        <CategoryChoice
          idPrefix={idPrefix}
          categories={choices}
          retiredId={retired?.id}
          failed={categories.isError && !categories.data}
          selected={values.categoryId}
          error={errors.categoryId?.message}
          field={register('categoryId')}
        />

        <TextField
          id={`${idPrefix}-title`}
          label="Service title"
          hint="Say what the customer gets, in a few words."
          error={errors.title?.message}
          {...register('title')}
        />
        <TextAreaField
          id={`${idPrefix}-description`}
          label="Description"
          rows={3}
          hint="Optional. What’s included, and what isn’t."
          error={errors.description?.message}
          {...register('description')}
        />

        <fieldset aria-describedby={errors.pricingType ? `${idPrefix}-pricing-error` : undefined}>
          <legend className="mb-3 font-medium text-sm">How do you charge?</legend>
          <div className="grid grid-cols-2 gap-3">
            <PricingChoice
              icon={IndianRupee}
              title="Fixed price"
              body="One price for the whole job"
              checked={fixed}
              value="FIXED"
              field={register('pricingType')}
            />
            <PricingChoice
              icon={Clock}
              title="Hourly rate"
              body="Customers book the hours they need"
              checked={!fixed}
              value="HOURLY"
              field={register('pricingType')}
            />
          </div>
          {errors.pricingType?.message ? (
            <div className="mt-2">
              <FieldError id={`${idPrefix}-pricing-error`}>{errors.pricingType.message}</FieldError>
            </div>
          ) : null}
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            id={`${idPrefix}-price`}
            label={fixed ? 'Price' : 'Hourly rate'}
            prefix="₹"
            inputMode="decimal"
            autoComplete="off"
            error={errors.price?.message}
            {...register('price')}
          />
          {fixed ? (
            <SelectField
              key="duration"
              id={`${idPrefix}-duration`}
              label="How long it takes"
              error={errors.durationMinutes?.message}
              {...register('durationMinutes')}
            >
              <DurationOptions />
            </SelectField>
          ) : (
            <SelectField
              key="minimum"
              id={`${idPrefix}-minimum`}
              label="Shortest booking"
              error={errors.minimumDurationMinutes?.message}
              {...register('minimumDurationMinutes')}
            >
              <DurationOptions />
            </SelectField>
          )}
        </div>

        {/* On small screens the preview sits right after the fields it reflects. */}
        {wide ? null : preview}

        <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
          {secondaryAction}
          <Button type="submit" size="lg" disabled={isSubmitting} className="sm:ml-auto">
            {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            {isSubmitting ? submittingLabel : submitLabel}
          </Button>
        </div>
      </div>

      {wide ? (
        <div>
          <div className="sticky top-24">{preview}</div>
        </div>
      ) : null}
    </form>
  )
}

function DurationOptions() {
  return (
    <>
      <option value="" disabled>
        Choose a length
      </option>
      {DURATION_OPTIONS.map((minutes) => (
        <option key={minutes} value={String(minutes)}>
          {formatDuration(minutes)}
        </option>
      ))}
    </>
  )
}

interface CategoryChoiceProps {
  idPrefix: string
  categories: Category[] | undefined
  failed: boolean
  /** A retired category still shown because the service is in it. */
  retiredId?: string
  selected: string
  error?: string
  field: UseFormRegisterReturn<'categoryId'>
}

/** One category per service, picked from tiles that carry the category artwork. */
function CategoryChoice({
  idPrefix,
  categories,
  failed,
  retiredId,
  selected,
  error,
  field,
}: CategoryChoiceProps) {
  const errorId = error ? `${idPrefix}-category-error` : undefined
  return (
    <fieldset aria-describedby={errorId}>
      <legend className="mb-3 font-medium text-sm">Category</legend>
      {categories ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {categories.map((category) => {
            const Icon = categoryIcon(category.slug)
            const checked = selected === category.id
            return (
              <label
                key={category.id}
                className={cn(
                  'flex cursor-pointer items-center gap-2.5 rounded-xl border bg-card px-3 py-3 shadow-xs transition-[border-color,background-color] hover:border-foreground/40 sm:flex-col sm:items-start sm:gap-3',
                  'has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
                  checked && 'border-primary bg-accent shadow-none hover:border-primary'
                )}
              >
                <input type="radio" value={category.id} className="sr-only" {...field} />
                <Icon
                  aria-hidden="true"
                  strokeWidth={1.75}
                  className={cn(
                    'size-5 shrink-0',
                    checked ? 'text-accent-foreground' : 'text-muted-foreground'
                  )}
                />
                <span
                  className={cn(
                    'font-semibold text-sm leading-tight',
                    checked && 'text-accent-foreground'
                  )}
                >
                  {category.name}
                  {category.id === retiredId ? (
                    <span className="mt-0.5 block font-normal text-muted-foreground text-xs">
                      No longer listed
                    </span>
                  ) : null}
                </span>
              </label>
            )
          })}
        </div>
      ) : failed ? (
        <FieldError>Categories couldn’t be loaded. Reload the page to try again.</FieldError>
      ) : (
        <div role="status" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <span className="sr-only">Loading categories</span>
          {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((key) => (
            <Skeleton key={key} className="h-12 rounded-xl sm:h-20" />
          ))}
        </div>
      )}
      {retiredId && selected === retiredId && !error ? (
        <p className="mt-2 text-muted-foreground text-sm">
          This category is no longer listed. You can keep editing the service, but resuming it after
          a pause needs one of the listed categories.
        </p>
      ) : null}
      {error ? (
        <div className="mt-2">
          <FieldError id={errorId}>{error}</FieldError>
        </div>
      ) : null}
    </fieldset>
  )
}

interface PricingChoiceProps {
  icon: LucideIcon
  title: string
  body: string
  value: OfferingValues['pricingType']
  checked: boolean
  field: UseFormRegisterReturn<'pricingType'>
}

/** A radio drawn as a choosable slip, like sign-up's role choice. */
function PricingChoice({ icon: Icon, title, body, value, checked, field }: PricingChoiceProps) {
  return (
    <label
      className={cn(
        'relative flex cursor-pointer flex-col rounded-xl border bg-card p-4 shadow-xs transition-[border-color,background-color,box-shadow] hover:border-foreground/40',
        'has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
        checked && 'border-primary bg-accent shadow-none hover:border-primary'
      )}
    >
      <input type="radio" value={value} className="sr-only" {...field} />
      <span className="flex items-center justify-between">
        <Icon
          aria-hidden="true"
          className={cn('size-5', checked ? 'text-accent-foreground' : 'text-muted-foreground')}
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
      <span className={cn('mt-3 font-semibold leading-tight', checked && 'text-accent-foreground')}>
        {title}
      </span>
      <span className="mt-1 text-muted-foreground text-sm leading-snug">{body}</span>
    </label>
  )
}
