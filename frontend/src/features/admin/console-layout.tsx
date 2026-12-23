import { NavLink, Outlet } from 'react-router'
import { cn } from '@/lib/utils'

const SECTIONS = [
  { label: 'Overview', to: '/admin' },
  { label: 'Pros to approve', to: '/admin/pros' },
  { label: 'People', to: '/admin/people' },
  { label: 'Reviews', to: '/admin/reviews' },
  { label: 'Categories', to: '/admin/categories' },
  { label: 'Cities', to: '/admin/cities' },
]

/** The admin console: its sections, then the one that's open. */
export function ConsoleLayout() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-5 pb-16 sm:px-8 lg:pb-24">
      {/* A grid on phones, so every section is in sight without sideways scrolling. */}
      <nav aria-label="Admin console">
        <ul className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 sm:flex sm:w-max">
          {SECTIONS.map((section) => (
            <li key={section.to}>
              <NavLink
                to={section.to}
                end={section.to === '/admin'}
                className={({ isActive }) =>
                  cn(
                    'flex h-10 items-center justify-center rounded-lg px-2 text-center font-semibold text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-4',
                    isActive && 'bg-card text-foreground shadow-xs'
                  )
                }
              >
                {section.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  )
}
