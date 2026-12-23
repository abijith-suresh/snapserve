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
  /** Where there is room, put the bio beside the short fields. Not with the phone. */
  split?: boolean
}

/** Name, headline, bio, experience and, in onboarding, the phone. */
export function BasicsFields({
  idPrefix,
  field,
  errors,
  withPhone = false,
  split = false,
}: BasicsFieldsProps) {
  const name = (
    <TextField
      id={`${idPrefix}-name`}
      label="Your name"
      autoComplete="name"
      error={errors.displayName}
      {...field('displayName')}
    />
  )
  const headline = (
    <TextField
      id={`${idPrefix}-headline`}
      label="Headline"
      error={errors.headline}
      {...field('headline')}
    />
  )
  const bio = (
    <TextAreaField
      id={`${idPrefix}-bio`}
      label="About your work"
      rows={5}
      boxClassName={split ? '@2xl:h-54' : undefined}
      error={errors.bio}
      {...field('bio')}
    />
  )
  const years = (
    <TextField
      id={`${idPrefix}-years`}
      label="Years of experience (optional)"
      inputMode="numeric"
      className="sm:max-w-60"
      error={errors.yearsExperience}
      {...field('yearsExperience')}
    />
  )

  if (split) {
    return (
      <div className="grid @2xl:grid-cols-2 gap-x-6 gap-y-5">
        <div className="grid content-start gap-5">
          {name}
          {headline}
          {years}
        </div>
        {bio}
      </div>
    )
  }
  return (
    <>
      {name}
      {headline}
      {bio}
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
      {years}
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
    <fieldset id={id} aria-describedby={errorId} tabIndex={-1} className="@container outline-none">
      <legend className="mb-2 font-medium text-sm">Choose every city you work in</legend>
      {cities ? (
        <ul className="grid @2xl:grid-cols-4 @lg:grid-cols-3 grid-cols-2 gap-2.5">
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
        <div role="status" className="grid @2xl:grid-cols-4 @lg:grid-cols-3 grid-cols-2 gap-2.5">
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
