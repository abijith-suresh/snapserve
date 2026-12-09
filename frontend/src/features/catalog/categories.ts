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
 * so this icon-and-blurb pairing is the category artwork.
 */
export interface ServiceCategory {
  slug: string
  name: string
  blurb: string
  icon: LucideIcon
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  { slug: 'plumbing', name: 'Plumbing', blurb: 'Leaks, taps, drains, fittings', icon: Droplets },
  {
    slug: 'electrical',
    name: 'Electrical',
    blurb: 'Wiring, switches, lights, fans',
    icon: PlugZap,
  },
  { slug: 'cleaning', name: 'Cleaning', blurb: 'Deep cleans, kitchens, bathrooms', icon: SprayCan },
  { slug: 'gardening', name: 'Gardening', blurb: 'Lawns, pruning, balcony plants', icon: Sprout },
  {
    slug: 'painting',
    name: 'Painting',
    blurb: 'Rooms, touch-ups, waterproofing',
    icon: PaintRoller,
  },
  {
    slug: 'appliance-repair',
    name: 'Appliance repair',
    blurb: 'ACs, fridges, washing machines',
    icon: WashingMachine,
  },
  { slug: 'carpentry', name: 'Carpentry', blurb: 'Furniture, doors, shelves', icon: Hammer },
  {
    slug: 'pest-control',
    name: 'Pest control',
    blurb: 'Termites, cockroaches, mosquitoes',
    icon: Bug,
  },
]

export function findCategory(slug: string | null | undefined): ServiceCategory | undefined {
  return SERVICE_CATEGORIES.find((category) => category.slug === slug)
}

/** The artwork for a category from the API; categories added later get a generic tool. */
export function categoryIcon(slug: string | null | undefined): LucideIcon {
  return findCategory(slug)?.icon ?? Wrench
}
