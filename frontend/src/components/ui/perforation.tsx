import { cn } from '@/lib/utils'

/**
 * The job slip's tear line: a dashed rule with a half-circle notch bitten from each side. Each notch
 * is a full circle clipped to the half inside the card (plus the 1px of card border it covers), so
 * nothing is painted outside the card and the notch reads the same on any page colour and in both
 * themes. Place it as a direct child of a bordered, `relative` card with no horizontal padding.
 *
 * The notch is filled with the page background colour (`bg-background`), so the card must sit
 * directly on the page: on a tinted or muted surface the bite would show the wrong colour.
 */
export function Perforation({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('relative h-0 border-t-2 border-dashed', className)}>
      <span className="absolute top-[-11px] -left-3 size-6 rounded-full border bg-background [clip-path:inset(0_0_0_calc(50%-1px))]" />
      <span className="absolute top-[-11px] -right-3 size-6 rounded-full border bg-background [clip-path:inset(0_calc(50%-1px)_0_0)]" />
    </div>
  )
}
