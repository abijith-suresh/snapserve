import { Link } from 'react-router'
import { useViewerRole } from '@/app/navigation'
import { useCategories } from '@/features/pro/api'
import { useSession } from '@/shared/api/session'
import { Wordmark } from './wordmark'

const linkClass =
  'inline-block rounded-sm py-1.5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:py-3'

export function SiteFooter() {
  const year = new Date().getFullYear()
  const categories = useCategories()
  const session = useSession()
  // Not while the session is still being checked: the guest links would show, then vanish.
  const isGuest = useViewerRole() === 'guest' && session.status !== 'loading'

  return (
    <footer className="mt-auto border-t bg-muted/50">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-x-6 gap-y-6 px-5 py-10 sm:grid-cols-3 sm:px-8">
        <div className="col-span-2 sm:col-span-1">
          <Wordmark />
        </div>

        <nav aria-label="Services">
          <h2 className="font-semibold text-sm">Services</h2>
          <ul className="mt-2 grid justify-items-start text-sm">
            {categories.data?.map((category) => (
              <li key={category.slug}>
                <Link to={`/pros?category=${category.slug}`} className={linkClass}>
                  {category.name}
                </Link>
              </li>
            ))}
            {/* Never an empty heading: with no list to show, there is still somewhere to go. */}
            {categories.data?.length === 0 || (categories.isError && !categories.data) ? (
              <li>
                <Link to="/pros" className={linkClass}>
                  Browse all services
                </Link>
              </li>
            ) : null}
          </ul>
        </nav>

        <nav aria-label="SnapServe">
          <h2 className="font-semibold text-sm">SnapServe</h2>
          <ul className="mt-2 grid justify-items-start text-sm">
            <li>
              <Link to="/pros" className={linkClass}>
                Find a pro
              </Link>
            </li>
            {isGuest ? (
              <>
                <li>
                  <Link to="/become-a-pro" className={linkClass}>
                    Become a pro
                  </Link>
                </li>
                <li>
                  <Link to="/login" className={linkClass}>
                    Log in
                  </Link>
                </li>
                <li>
                  <Link to="/signup" className={linkClass}>
                    Sign up
                  </Link>
                </li>
              </>
            ) : null}
          </ul>
        </nav>
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-6xl px-5 py-5 text-muted-foreground text-xs sm:px-8">
          © {year} SnapServe
        </p>
      </div>
    </footer>
  )
}
