import { Check } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * One choice in a small set, drawn as a tile with its mark: round for one of several (radio),
 * square where several can be chosen (checkbox). The native input keeps keyboard and screen reader
 * behaviour.
 */
export function ChoiceTile({
  type,
  checked,
  children,
  ...input
}: Omit<ComponentProps<'input'>, 'type' | 'children' | 'className'> & {
  type: 'radio' | 'checkbox'
  checked: boolean
  children: ReactNode
}) {
  return (
    <label
      className={cn(
        'relative flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3.5 py-2.5 transition-colors hover:border-foreground/40',
        'has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50',
        checked && 'border-primary bg-accent text-accent-foreground hover:border-primary'
      )}
    >
      <input type={type} checked={checked} {...input} className="sr-only" />
      <span
        aria-hidden="true"
        className={cn(
          'grid size-5 shrink-0 place-items-center border border-input bg-card',
          type === 'radio' ? 'rounded-full' : 'rounded-[5px]',
          checked && 'border-primary bg-primary text-primary-foreground'
        )}
      >
        {checked ? <Check className="size-3.5" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0 font-semibold leading-tight">{children}</span>
    </label>
  )
}
