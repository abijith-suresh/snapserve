import { Link } from 'react-router'
import { useViewerRole } from '@/app/navigation'
import { useSession } from '@/shared/api/session'
import { Page } from './page'
import { Wordmark } from './wordmark'

const linkClass =
  'inline-block rounded-sm py-1.5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:py-3'

const GUEST_LINKS = [
  { to: '/become-a-pro', label: 'Become a pro' },
  { to: '/login', label: 'Log in' },
]

/** One slim row, which wraps on a phone. */
export function SiteFooter() {
  const year = new Date().getFullYear()
  const session = useSession()
  // Not while the session is still being checked: the guest links would show, then vanish.
  const isGuest = useViewerRole() === 'guest' && session.status !== 'loading'
  const links = [{ to: '/pros', label: 'Find a pro' }, ...(isGuest ? GUEST_LINKS : [])]

  return (
    <footer className="mt-auto border-t bg-muted/50">
      <Page spacing="none" className="flex flex-wrap items-center gap-x-8 gap-y-2 py-4">
        <Wordmark />
        <nav aria-label="SnapServe">
          <ul className="flex flex-wrap gap-x-6 text-sm">
            {links.map((link) => (
              <li key={link.to}>
                <Link to={link.to} className={linkClass}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <p className="text-muted-foreground text-xs sm:ml-auto">© {year} SnapServe</p>
      </Page>
    </footer>
  )
}
