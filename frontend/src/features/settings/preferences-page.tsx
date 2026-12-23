import { type ThemePreference, useTheme } from '@/app/theme'
import { cn } from '@/lib/utils'
import { SettingsSection } from './settings-section'

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Device' },
]

/** Choices kept on this device; they apply at once, so there is nothing to save. */
export function PreferencesPage() {
  const { theme, setTheme } = useTheme()

  return (
    <SettingsSection title="Preferences">
      <fieldset>
        <legend className="mb-3 font-medium text-sm">Theme</legend>
        <div className="grid max-w-sm grid-cols-3 gap-1 rounded-xl border bg-card p-1">
          {THEMES.map(({ value, label }) => (
            <label
              key={value}
              className={cn(
                'grid min-h-11 cursor-pointer place-items-center rounded-lg font-semibold text-sm transition-colors',
                'has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
                theme === value
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={theme === value}
                onChange={() => setTheme(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </SettingsSection>
  )
}
