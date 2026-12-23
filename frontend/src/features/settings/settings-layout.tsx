import { ArrowLeft, ChevronRight } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { onIntent, usePrefetchPage } from '@/app/prefetch'
import { useProSetupState } from '@/features/pro/api'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { type SettingsGroup, settingsGroups } from './sections'

/** Matches Tailwind's md breakpoint, where the sidebar appears. */
const WIDE = '(min-width: 48rem)'

/**
 * Settings for every role: the sections in a sidebar, the chosen one beside it. A phone has no room
 * for both, so `/settings` is the list there and each section leads back to it.
 */
export function SettingsLayout() {
  const { pathname } = useLocation()
  const account = useSignedInAccount()
  const proSetup = useProSetupState()
  const wide = useMediaQuery(WIDE)
  const groups = settingsGroups(account.role, proSetup)
  const atIndex = /^\/settings\/?$/.test(pathname)
  // A page inside a section, such as one service, has its own way back.
  const atSection = /^\/settings\/[^/]+\/?$/.test(pathname)
  // Held unseen until a pro's profile says whether they have business sections.
  const holding = account.role === 'PROVIDER' && proSetup === 'loading'

  if (atIndex && wide) {
    const first = groups[0]?.links[0]
    return holding || !first ? null : <Navigate to={first.to} replace />
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 md:grid md:grid-cols-[12rem_minmax(0,1fr)] md:gap-10 lg:gap-16 lg:py-12">
      {wide ? (
        <div>
          <div className="sticky top-24">
            <Sections groups={groups} holding={holding} />
          </div>
        </div>
      ) : null}
      {atIndex ? (
        <div>
          <title>Settings | SnapServe</title>
          <h1 className="mb-6 font-bold text-headline">Settings</h1>
          <Sections groups={groups} holding={holding} list />
        </div>
      ) : (
        <div className="min-w-0">
          {!wide && atSection ? (
            <Link
              to="/settings"
              className="-mt-3 mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Settings
            </Link>
          ) : null}
          <Outlet />
        </div>
      )}
    </div>
  )
}

/** The section links: a sidebar beside the content, or full-width rows on a phone. */
function Sections({
  groups,
  holding,
  list = false,
}: {
  groups: SettingsGroup[]
  holding: boolean
  list?: boolean
}) {
  const prefetch = usePrefetchPage()

  return (
    <nav aria-label="Settings" className={cn('grid', list ? 'gap-8' : 'gap-6')}>
      {groups.map((group) => (
        <div key={group.title ?? 'all'} className={cn(holding && 'invisible')}>
          {group.title ? (
            <h2 className={cn('mb-1 font-semibold text-muted-foreground text-sm', !list && 'px-3')}>
              {group.title}
            </h2>
          ) : null}
          <ul className={cn('grid', list ? 'divide-y border-y' : 'gap-0.5')}>
            {group.links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  {...onIntent(() => prefetch(link.to))}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
                      list
                        ? 'min-h-14 justify-between gap-3 font-semibold'
                        : 'min-h-10 pointer-coarse:min-h-11 rounded-lg px-3 font-medium text-muted-foreground text-sm hover:text-foreground',
                      !list &&
                        isActive &&
                        'bg-accent text-accent-foreground hover:text-accent-foreground'
                    )
                  }
                >
                  {link.label}
                  {list ? (
                    <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
                  ) : null}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}
