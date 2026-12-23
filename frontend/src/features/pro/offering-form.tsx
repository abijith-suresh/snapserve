import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { type UseFormRegisterReturn, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { ChoiceTile } from '@/components/ui/choice-tile'
import { Skeleton } from '@/components/ui/skeleton'
import {
  FieldError,
  FormAlert,
  SelectField,
  TextAreaField,
  TextField,
} from '@/features/auth/form-fields'
import { applyProblem, NETWORK_ERROR } from '@/features/auth/server-errors'
import { useUnsavedChanges } from '@/features/settings/unsaved-changes'
import { cn } from '@/lib/utils'
import {
  type Category,
  type CreateOfferingRequest,
  type Offering,
  useCategories,
  useRefreshCatalogOnRejection,
} from './api'
import { DURATION_OPTIONS, formatDuration } from './format'
import { OFFERING_FIELDS, type OfferingValues, offeringSchema, toOfferingRequest } from './schemas'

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
  /** The settings editor asks before unsaved changes are left. */
  guarded?: boolean
  /**
   * The category the service is in now. Shown even if it has been retired, so the editor doesn't
   * silently lose it; the API asks for a listed one again only when the service is resumed.
   */
  currentCategory?: Category
}

/** Create or edit a service. */
export function OfferingForm({
  idPrefix,
  defaultValues,
  save,
  onSaved,
  submitLabel,
  submittingLabel,
  secondaryAction,
  guarded = false,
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
    formState: { errors, isSubmitting, isDirty },
  } = useForm<OfferingValues>({ resolver: zodResolver(offeringSchema), defaultValues })
  const values = useWatch({ control }) as OfferingValues
  const fixed = values.pricingType === 'FIXED'
  const retired =
    currentCategory && categories.data?.every((item) => item.id !== currentCategory.id)
      ? currentCategory
      : undefined
  const choices = categories.data && retired ? [...categories.data, retired] : categories.data
  const unsaved = useUnsavedChanges(guarded && isDirty)

  async function onSubmit(form: OfferingValues) {
    setFormError(null)
    try {
      const { data, error } = await save(toOfferingRequest(form))
      if (data) {
        unsaved.allow()
        onSaved(data)
      } else {
        refreshCatalog(error)
        setFormError(applyProblem(error, OFFERING_FIELDS, setError))
      }
    } catch {
      setFormError(NETWORK_ERROR)
    }
  }

  return (
    // As wide as it is given: a column in set-up, two beside each other in settings.
    <div className="@container">
      <form noValidate onSubmit={handleSubmit(onSubmit)} className="grid min-w-0 gap-5">
        {unsaved.dialog}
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

        <div className="grid @2xl:grid-cols-2 gap-x-6 gap-y-5">
          <div className="grid content-start gap-5">
            <TextField
              id={`${idPrefix}-title`}
              label="Service title"
              error={errors.title?.message}
              {...register('title')}
            />

            <fieldset
              aria-describedby={errors.pricingType ? `${idPrefix}-pricing-error` : undefined}
            >
              <legend className="mb-2 font-medium text-sm">How do you charge?</legend>
              <div className="grid grid-cols-2 gap-3">
                <ChoiceTile type="radio" value="FIXED" checked={fixed} {...register('pricingType')}>
                  Fixed price
                </ChoiceTile>
                <ChoiceTile
                  type="radio"
                  value="HOURLY"
                  checked={!fixed}
                  {...register('pricingType')}
                >
                  By the hour
                </ChoiceTile>
              </div>
              {errors.pricingType?.message ? (
                <div className="mt-2">
                  <FieldError id={`${idPrefix}-pricing-error`}>
                    {errors.pricingType.message}
                  </FieldError>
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
          </div>
          <TextAreaField
            id={`${idPrefix}-description`}
            label="Description (optional)"
            rows={3}
            boxClassName="@2xl:h-55"
            error={errors.description?.message}
            {...register('description')}
          />
        </div>

        {/* The editor saves then offers to cancel; a step of set-up goes back, then on. */}
        <div
          className={cn(
            'flex gap-3 sm:flex-row sm:items-center',
            guarded ? 'flex-col' : 'flex-col-reverse'
          )}
        >
          {guarded ? null : secondaryAction}
          <Button
            type="submit"
            size={guarded ? 'default' : 'lg'}
            disabled={isSubmitting}
            className={cn(!guarded && 'sm:ml-auto')}
          >
            {isSubmitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            {isSubmitting ? submittingLabel : submitLabel}
          </Button>
          {guarded ? secondaryAction : null}
        </div>
      </form>
    </div>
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

/** One category per service. */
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
      <legend className="mb-2 font-medium text-sm">Category</legend>
      {categories ? (
        <div className="grid @2xl:grid-cols-4 @lg:grid-cols-3 grid-cols-2 gap-2.5">
          {categories.map((category) => (
            <ChoiceTile
              key={category.id}
              type="radio"
              value={category.id}
              checked={selected === category.id}
              {...field}
            >
              {category.name}
              {category.id === retiredId ? (
                <span className="block font-normal text-muted-foreground text-xs">
                  No longer listed
                </span>
              ) : null}
            </ChoiceTile>
          ))}
        </div>
      ) : failed ? (
        <FieldError>Categories couldn’t be loaded. Reload the page to try again.</FieldError>
      ) : (
        <div role="status" className="grid @2xl:grid-cols-4 @lg:grid-cols-3 grid-cols-2 gap-2.5">
          <span className="sr-only">Loading categories</span>
          {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((key) => (
            <Skeleton key={key} className="h-12 rounded-lg" />
          ))}
        </div>
      )}
      {retiredId && selected === retiredId && !error ? (
        <p className="mt-2 text-muted-foreground text-sm">
          This category is no longer listed. Resuming the service after a pause needs a listed one.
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
