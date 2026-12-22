import { Link } from 'react-router'
import { useViewerRole } from '@/app/navigation'
import { useCategories } from '@/features/pro/api'
import { Wordmark } from './wordmark'

const linkClass =
  'rounded-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50'

export function SiteFooter() {
  const year = new Date().getFullYear()
  const categories = useCategories()
  const isGuest = useViewerRole() === 'guest'

  return (
    <footer className="mt-auto border-t bg-muted/50">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[1.2fr_1.3fr_0.8fr]">
        <div className="max-w-xs">
          <Wordmark />
          <p className="mt-4 text-muted-foreground text-sm leading-relaxed">
            Find a local pro for work around the home, request a time that suits you, and hear back
            when they confirm.
          </p>
        </div>

        <nav aria-label="Services">
          <h2 className="font-semibold text-sm">Services</h2>
          {categories.data?.length ? (
            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
              {categories.data?.map((category) => (
                <li key={category.slug}>
                  <Link to={`/pros?category=${category.slug}`} className={linkClass}>
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            // Never an empty heading: with no list to show, there is still somewhere to go.
            <p className="mt-4 text-sm">
              <Link to="/pros" className={linkClass}>
                Browse all services
              </Link>
            </p>
          )}
        </nav>

        <nav aria-label="SnapServe">
          <h2 className="font-semibold text-sm">SnapServe</h2>
          <ul className="mt-4 grid gap-y-2.5 text-sm">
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
