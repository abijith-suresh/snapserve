import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { SelectField, TextAreaField, TextField } from '@/features/auth/form-fields'
import type { PublicProvider } from '@/features/discovery/api'
import { NOTE_MAX } from './schemas'
import type { JobAddress } from './use-job-address'

/** Where the job is, and anything to add. The saved address is offered first. */
export function AddressStep({ pro, address }: { pro: PublicProvider; address: JobAddress }) {
  const { form, values, showSaved, savedElsewhere } = address
  const { errors } = form.formState
  const box = useRef<HTMLDivElement>(null)
  // The pressed button goes away with the switch, so focus moves to what replaced it.
  const switchTo = (change: () => void, target: string) => {
    change()
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(target)?.focus())
  }

  return (
    <div ref={box} className="grid grid-cols-[minmax(0,1fr)] items-start gap-10 lg:grid-cols-2">
      {showSaved ? (
        <div>
          <p className="font-medium text-muted-foreground text-sm">Your saved address</p>
          <address className="mt-1 break-words text-lg not-italic leading-relaxed">
            {values.addressLine1}
            {values.addressLine2 ? <span className="block">{values.addressLine2}</span> : null}
            <span className="block">
              {pro.cities.find((city) => city.slug === values.citySlug)?.name} {values.postalCode}
            </span>
          </address>
          <Button
            type="button"
            variant="link"
            className="h-11 px-0"
            data-another
            onClick={() => switchTo(address.enterAnother, 'input')}
          >
            Use another address
          </Button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {savedElsewhere ? (
            <p className="text-sm sm:col-span-2">
              Your saved address is in {savedElsewhere}, outside the area served here.
            </p>
          ) : null}
          <TextField
            id="booking-line1"
            label="House or flat, and street"
            autoComplete="address-line1"
            className="sm:col-span-2"
            error={errors.addressLine1?.message}
            {...form.register('addressLine1')}
          />
          <TextField
            id="booking-line2"
            label="Area or landmark (optional)"
            autoComplete="address-line2"
            className="sm:col-span-2"
            error={errors.addressLine2?.message}
            {...form.register('addressLine2')}
          />
          <SelectField
            id="booking-city"
            label="City"
            autoComplete="address-level2"
            error={errors.citySlug?.message}
            {...form.register('citySlug')}
          >
            <option value="" disabled>
              Choose a city
            </option>
            {pro.cities.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </SelectField>
          <TextField
            id="booking-pin"
            label="PIN code"
            autoComplete="postal-code"
            inputMode="numeric"
            maxLength={6}
            error={errors.postalCode?.message}
            {...form.register('postalCode')}
          />
          <label className="flex min-h-11 items-center gap-3 text-sm sm:col-span-2">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              {...address.saveField}
            />
            Save as my address
          </label>
          {address.usable ? (
            <Button
              type="button"
              variant="link"
              className="h-11 justify-self-start px-0"
              onClick={() => switchTo(address.pickSaved, '[data-another]')}
            >
              Use my saved address
            </Button>
          ) : null}
        </div>
      )}

      <TextAreaField
        id="booking-note"
        label="Note (optional)"
        className="lg:[&_textarea]:min-h-40"
        error={errors.note?.message}
        // The limit only matters to someone close to it.
        counter={
          values.note.length > NOTE_MAX * 0.8
            ? { length: values.note.length, max: NOTE_MAX }
            : undefined
        }
        {...form.register('note')}
      />
    </div>
  )
}
