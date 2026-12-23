import type { SectionGroup } from '@/components/layout/section-layout'

export const CONSOLE_GROUPS: SectionGroup[] = [
  {
    links: [
      { label: 'Overview', to: '/admin' },
      { label: 'Pros to approve', to: '/admin/pros' },
      { label: 'People', to: '/admin/people' },
      { label: 'Reviews', to: '/admin/reviews' },
      { label: 'Categories', to: '/admin/categories' },
      { label: 'Cities', to: '/admin/cities' },
    ],
  },
]
