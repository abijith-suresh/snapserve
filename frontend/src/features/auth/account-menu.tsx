import { House, LogOut, Settings } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { UserAvatar } from '@/components/user-avatar'
import { logout } from '@/shared/api/client'
import type { Account } from '@/shared/api/session'
import { homeFor, ROLE_LABEL } from './homes'

const HOME_LABEL: Record<Account['role'], string> = {
  CUSTOMER: 'Your bookings',
  PROVIDER: 'Dashboard',
  ADMIN: 'Admin overview',
}

/**
 * Logs out of this device. Guarded pages then send the person home (see RequireRole). If the API
 * can't be reached they stay signed in and are told to try again.
 */
export function useLogout() {
  return async () => {
    try {
      await logout()
    } catch {
      toast.error('Couldn’t log out. Check your connection and try again.')
      return
    }
    toast.success('Logged out')
  }
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

/** Avatar button in the header with who is signed in, their home and log out. */
export function AccountMenu({ account }: { account: Account }) {
  const onLogout = useLogout()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 rounded-full pr-1 pl-1 sm:pr-3">
          <UserAvatar name={account.displayName} photoUrl={account.photoUrl} />
          <span className="hidden max-w-[10rem] truncate sm:inline">
            {firstName(account.displayName)}
          </span>
          <span className="sr-only">Account menu</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-start gap-3 py-2 font-normal">
          <UserAvatar name={account.displayName} photoUrl={account.photoUrl} size="lg" />
          <span className="grid min-w-0 gap-0.5">
            <span className="truncate font-semibold text-foreground">{account.displayName}</span>
            <span className="truncate text-muted-foreground text-xs">{account.email}</span>
            <Badge variant="outline" className="mt-1">
              {ROLE_LABEL[account.role]}
            </Badge>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={homeFor(account.role)}>
            <House />
            {HOME_LABEL[account.role]}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/account">
            <Settings />
            Account settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void onLogout()}>
          <LogOut />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
