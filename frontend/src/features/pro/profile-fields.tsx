import { useEffect, useRef } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { ChoiceTile } from '@/components/ui/choice-tile'
import { Skeleton } from '@/components/ui/skeleton'
import { FieldError, TextAreaField, TextField } from '@/features/auth/form-fields'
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
          label="Years of experience (optional)"
          inputMode="numeric"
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
}

/** The cities a pro serves, any number of them, as checkboxes. */
export function CityPicker({
  id,
  cities: offered,
  current = [],
  value,
  onChange,
  error,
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
      <legend className="mb-3 font-medium text-sm">Choose every city you work in</legend>
      {cities ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {cities.map((city) => (
            <li key={city.id}>
              <ChoiceTile
                type="checkbox"
                checked={selected.has(city.id)}
                onChange={() => toggle(city.id)}
              >
                {city.name}
                {retired.includes(city) ? (
                  <span className="block font-normal text-muted-foreground text-xs">
                    No longer offered
                  </span>
                ) : null}
              </ChoiceTile>
            </li>
          ))}
        </ul>
      ) : (
        <div role="status" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <span className="sr-only">Loading cities</span>
          {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
            <Skeleton key={key} className="h-12 rounded-lg" />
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
