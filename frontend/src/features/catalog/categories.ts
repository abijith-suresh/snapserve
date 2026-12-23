import {
  Bug,
  Droplets,
  Hammer,
  type LucideIcon,
  PaintRoller,
  PlugZap,
  SprayCan,
  Sprout,
  WashingMachine,
  Wrench,
} from 'lucide-react'

/**
 * The default service categories and the artwork the UI pairs with them.
 * Category names will come from the catalog API; offerings have no images,
 * so this icon is the category artwork.
 */
export interface ServiceCategory {
  slug: string
  name: string
  icon: LucideIcon
  /** Background and text classes for a photo-less pro in this trade, readable in both themes. */
  tint: string
}

const TINTS = {
  plumbing: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
  electrical: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  cleaning: 'bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200',
  gardening: 'bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200',
  painting: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
  'appliance-repair': 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200',
  carpentry: 'bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200',
  'pest-control': 'bg-lime-100 text-lime-900 dark:bg-lime-950 dark:text-lime-200',
} as const

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    slug: 'plumbing',
    name: 'Plumbing',
    icon: Droplets,
    tint: TINTS.plumbing,
  },
  {
    slug: 'electrical',
    name: 'Electrical',
    icon: PlugZap,
    tint: TINTS.electrical,
  },
  {
    slug: 'cleaning',
    name: 'Cleaning',
    icon: SprayCan,
    tint: TINTS.cleaning,
  },
  {
    slug: 'gardening',
    name: 'Gardening',
    icon: Sprout,
    tint: TINTS.gardening,
  },
  {
    slug: 'painting',
    name: 'Painting',
    icon: PaintRoller,
    tint: TINTS.painting,
  },
  {
    slug: 'appliance-repair',
    name: 'Appliance repair',
    icon: WashingMachine,
    tint: TINTS['appliance-repair'],
  },
  {
    slug: 'carpentry',
    name: 'Carpentry',
    icon: Hammer,
    tint: TINTS.carpentry,
  },
  {
    slug: 'pest-control',
    name: 'Pest control',
    icon: Bug,
    tint: TINTS['pest-control'],
  },
]

export function findCategory(slug: string | null | undefined): ServiceCategory | undefined {
  return SERVICE_CATEGORIES.find((category) => category.slug === slug)
}

const NEUTRAL_TINT = 'bg-accent text-accent-foreground'

/** The avatar tint for a pro's first trade; neutral for categories added later. */
export function categoryTint(slug: string | null | undefined): string {
  return findCategory(slug)?.tint ?? NEUTRAL_TINT
}

/** The artwork for a category from the API; categories added later get a generic tool. */
export function categoryIcon(slug: string | null | undefined): LucideIcon {
  return findCategory(slug)?.icon ?? Wrench
}
