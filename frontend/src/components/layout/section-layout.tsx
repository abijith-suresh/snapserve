import { ArrowLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { onIntent, usePrefetchPage } from '@/app/prefetch'
import { useMediaQuery } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'

/** Matches Tailwind's md breakpoint, where the sidebar appears. */
const WIDE = '(min-width: 48rem)'

export function useWide() {
  return useMediaQuery(WIDE)
}

export interface SectionLink {
  label: string
  to: string
  /** Something waiting there, shown on the phone's list. */
  count?: number
}

export interface SectionGroup {
  /** Shown above the links; a single group needs none. */
  title?: string
  links: SectionLink[]
}

interface SectionLayoutProps {
  /** The area's name: the navigation's label and the way back on a phone. */
  name: string
  /** The area's own address. */
  root: string
  groups: SectionGroup[]
  /** The links are not known yet: they hold their places unseen. */
  holding?: boolean
  children: ReactNode
}

/**
 * An area with several sections: a sidebar beside the open one. A phone has no room for both, so
 * the area's own address lists the sections there and each section leads back to it.
 */
export function SectionLayout({
  name,
  root,
  groups,
  holding = false,
  children,
}: SectionLayoutProps) {
  const { pathname } = useLocation()
  const wide = useWide()
  const path = pathname.replace(/\/$/, '')
  // A page inside a section, such as one service, has its own way back.
  const atSection = path !== root && path.slice(0, path.lastIndexOf('/')) === root

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 md:grid md:grid-cols-[12rem_minmax(0,1fr)] md:gap-10 lg:gap-16 lg:py-12">
      {wide ? (
        <div>
          <div className="sticky top-24">
            <SectionNav name={name} root={root} groups={groups} holding={holding} />
          </div>
        </div>
      ) : null}
      <div className="min-w-0">
        {!wide && atSection ? (
          <Link
            to={root}
            className="-mt-3 mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-sm font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {name}
          </Link>
        ) : null}
        {children}
      </div>
    </div>
  )
}

/** The section links: a sidebar, or with `list` full-width rows for a phone. */
export function SectionNav({
  name,
  root,
  groups,
  holding = false,
  list = false,
}: {
  name: string
  root: string
  groups: SectionGroup[]
  holding?: boolean
  list?: boolean
}) {
  const prefetch = usePrefetchPage()

  return (
    <nav aria-label={name} className={cn('grid', list ? 'gap-8' : 'gap-6')}>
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
                  end={link.to === root}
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
                    <span className="flex items-center gap-2">
                      {link.count ? <span className="tabular-nums">{link.count}</span> : null}
                      <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
                    </span>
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
