import { LogOut, Menu, Settings } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink } from 'react-router'
import { navFor, useViewerRole } from '@/app/navigation'
import { onIntent, usePrefetchPage } from '@/app/prefetch'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { UserAvatar } from '@/components/user-avatar'
import { AccountMenu, useLogout } from '@/features/auth/account-menu'
import { NotificationBell } from '@/features/notifications/notification-bell'
import { useProSetupState } from '@/features/pro/api'
import { cn } from '@/lib/utils'
import { useSession } from '@/shared/api/session'
import { ThemeToggle } from './theme-toggle'
import { Wordmark } from './wordmark'

export function SiteHeader() {
  const session = useSession()
  const role = useViewerRole()
  const proSetup = useProSetupState()
  // Until the session check settles nobody knows whose links these are, so none show.
  const checking = session.status === 'loading'
  const items = checking ? [] : navFor(role, { proSetup })
  const prefetch = usePrefetchPage()
  const [menuOpen, setMenuOpen] = useState(false)
  const onLogout = useLogout()
  const account = session.status === 'authenticated' ? session.account : null

  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-2 sm:gap-6 sm:px-8 min-[360px]:px-5">
        <Wordmark />

        <nav aria-label="Main" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  {...onIntent(() => prefetch(item.to))}
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-3 py-2 font-medium text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50',
                      isActive && 'text-foreground'
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center sm:gap-2 min-[360px]:gap-1">
          <ThemeToggle />
          <NotificationBell />
          {account ? <AccountMenu account={account} /> : null}
          {/* Held, unseen, while checking, so a guest's header doesn't shift when they appear. */}
          {session.status === 'anonymous' || checking ? (
            <div className={cn('hidden items-center gap-2 md:flex', checking && 'invisible')}>
              <Button asChild variant="ghost">
                <Link to="/login">Log in</Link>
              </Button>
              <Button asChild>
                <Link to="/signup">Sign up</Link>
              </Button>
            </div>
          ) : null}

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[85vw] max-w-sm gap-0">
              <SheetHeader className="h-16 justify-center border-b px-5">
                <SheetTitle className="text-lg">Menu</SheetTitle>
                <SheetDescription className="sr-only">Site navigation</SheetDescription>
              </SheetHeader>
              <nav aria-label="Main" className="px-3 py-4">
                <ul className="flex flex-col">
                  {items.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        {...onIntent(() => prefetch(item.to))}
                        onClick={() => setMenuOpen(false)}
                        className={({ isActive }) =>
                          cn(
                            'flex h-12 items-center rounded-lg px-3 font-semibold text-lg outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50',
                            isActive && 'bg-muted'
                          )
                        }
                      >
                        {item.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>
              {account ? (
                <div className="mt-auto flex flex-col gap-4 border-t p-5">
                  <div className="flex items-center gap-3">
                    <UserAvatar name={account.displayName} photoUrl={account.photoUrl} size="lg" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{account.displayName}</p>
                      <p className="truncate text-muted-foreground text-sm">{account.email}</p>
                    </div>
                  </div>
                  <Button asChild size="lg" variant="outline">
                    <Link to="/account" onClick={() => setMenuOpen(false)}>
                      <Settings aria-hidden="true" />
                      Account settings
                    </Link>
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => {
                      setMenuOpen(false)
                      void onLogout()
                    }}
                  >
                    <LogOut aria-hidden="true" />
                    Log out
                  </Button>
                </div>
              ) : null}
              {session.status === 'anonymous' ? (
                <div className="mt-auto flex flex-col gap-2 border-t p-5">
                  <Button asChild size="lg">
                    <Link to="/signup" onClick={() => setMenuOpen(false)}>
                      Sign up
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <Link to="/login" onClick={() => setMenuOpen(false)}>
                      Log in
                    </Link>
                  </Button>
                </div>
              ) : null}
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
