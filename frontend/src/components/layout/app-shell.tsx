import { useEffect, useRef } from 'react'
import { Outlet, ScrollRestoration, useLocation } from 'react-router'
import { SiteFooter } from './site-footer'
import { SiteHeader } from './site-header'

/** Header, main content and footer shared by every page. */
export function AppShell() {
  const { pathname } = useLocation()
  const firstRender = useRef(true)

  // Move focus to the page content after client-side navigation, so screen
  // reader and keyboard users start at the new page rather than the old link.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    if (pathname) document.getElementById('main')?.focus({ preventScroll: true })
  }, [pathname])

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <SiteHeader />
      {/* At least a screenful: the footer starts below the fold, so it can't jump as data lands. */}
      <main
        id="main"
        tabIndex={-1}
        className="flex min-h-[calc(100dvh-4rem)] flex-1 flex-col outline-none"
      >
        <Outlet />
      </main>
      <SiteFooter />
      <ScrollRestoration />
    </div>
  )
}
