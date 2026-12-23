import { Check } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { Skeleton } from '@/components/ui/skeleton'
import { FieldError, TextAreaField, TextField } from '@/features/auth/form-fields'
import { cn } from '@/lib/utils'
import type { City } from './api'
import type { BasicsValues } from './schemas'

interface BasicsFieldsProps {
  idPrefix: string
  field: (name: keyof BasicsValues) => UseFormRegisterReturn
  errors: Partial<Record<keyof BasicsValues, string | undefined>>
  /** Onboarding asks for the phone here; settings keep it with the account's details. */
  withPhone?: boolean
}

/** Name, headline, bio, experience and, in onboarding, the phone. */
export function BasicsFields({ idPrefix, field, errors, withPhone = false }: BasicsFieldsProps) {
  return (
    <>
      <TextField
        id={`${idPrefix}-name`}
        label="Your name"
        autoComplete="name"
        hint="Your own name or your business name."
        error={errors.displayName}
        {...field('displayName')}
      />
      <TextField
        id={`${idPrefix}-headline`}
        label="Headline"
        hint="Shows under your name in search."
        error={errors.headline}
        {...field('headline')}
      />
      <TextAreaField
        id={`${idPrefix}-bio`}
        label="About your work"
        rows={5}
        hint="The jobs you take on, how you work, and anything customers should know."
        error={errors.bio}
        {...field('bio')}
      />
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_10rem]">
        {withPhone ? (
          <TextField
            id={`${idPrefix}-phone`}
            label="Phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            hint="Shared with customers once you accept their booking."
            error={errors.phone}
            {...field('phone')}
          />
        ) : null}
        <TextField
          id={`${idPrefix}-years`}
          label="Years of experience"
          inputMode="numeric"
          hint="Optional."
          error={errors.yearsExperience}
          {...field('yearsExperience')}
        />
      </div>
    </>
  )
}

interface CityPickerProps {
  id: string
  cities: City[] | undefined
  /**
   * The cities the pro already has. One that has since been retired is still shown, so it can be
   * kept or dropped; without it, saving would carry a choice nobody can see.
   */
  current?: City[]
  value: string[]
  onChange: (cityIds: string[]) => void
  error?: string
  legend?: string
}

/** The cities a pro serves, as toggles. Native checkboxes keep keyboard and screen readers. */
export function CityPicker({
  id,
  cities: offered,
  current = [],
  value,
  onChange,
  error,
  legend = 'Cities you work in',
}: CityPickerProps) {
  const errorId = error ? `${id}-error` : undefined
  const selected = new Set(value)
  const retired = offered
    ? current.filter((city) => offered.every((item) => item.id !== city.id))
    : []
  const cities = offered ? [...offered, ...retired] : undefined

  // A city picked here and retired before saving would stay chosen with nothing on screen to
  // untick, so it is let go as soon as the list no longer has it.
  const shown = cities ? value.filter((id) => cities.some((city) => city.id === id)) : value
  const dropped = shown.length < value.length
  const letGo = useRef(onChange)
  letGo.current = onChange
  const keep = shown.join(' ')
  useEffect(() => {
    if (dropped) letGo.current(keep ? keep.split(' ') : [])
  }, [dropped, keep])

  function toggle(cityId: string) {
    const next = new Set(selected)
    if (next.has(cityId)) next.delete(cityId)
    else next.add(cityId)
    // Keep the catalog's order so the saved list reads the same way everywhere.
    onChange((cities ?? []).map((city) => city.id).filter((cityId) => next.has(cityId)))
  }

  return (
    <fieldset id={id} aria-describedby={errorId} tabIndex={-1} className="outline-none">
      <legend className="mb-3 font-medium text-sm">{legend}</legend>
      {cities ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {cities.map((city) => {
            const checked = selected.has(city.id)
            return (
              <li key={city.id}>
                <label
                  className={cn(
                    'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 shadow-xs transition-[border-color,background-color] hover:border-foreground/40',
                    'has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
                    checked && 'border-primary bg-accent shadow-none hover:border-primary'
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={checked}
                    onChange={() => toggle(city.id)}
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      'grid size-5 shrink-0 place-items-center rounded-md border border-input bg-card',
                      checked && 'border-primary bg-primary text-primary-foreground'
                    )}
                  >
                    {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span
                      className={cn('block font-semibold', checked && 'text-accent-foreground')}
                    >
                      {city.name}
                    </span>
                    {retired.includes(city) ? (
                      <span className="block text-muted-foreground text-xs">No longer offered</span>
                    ) : city.state ? (
                      <span className="block truncate text-muted-foreground text-xs">
                        {city.state}
                      </span>
                    ) : null}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      ) : (
        <div role="status" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <span className="sr-only">Loading cities</span>
          {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
            <Skeleton key={key} className="h-14 rounded-xl" />
          ))}
        </div>
      )}
      {error ? (
        <div className="mt-3">
          <FieldError id={errorId}>{error}</FieldError>
        </div>
      ) : null}
    </fieldset>
  )
}
