import { Calendar, LayoutDashboard, Search, User } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router'
import { useAuthStore } from '@/features/auth/store'

const navigation = [
  { name: 'Dashboard', href: '/customer/dashboard', icon: LayoutDashboard },
  { name: 'Browse Specialists', href: '/customer/specialists', icon: Search },
  { name: 'My Bookings', href: '/customer/bookings', icon: Calendar },
  { name: 'Profile', href: '/customer/profile', icon: User },
]

export default function CustomerLayout() {
  const { logout, user } = useAuthStore()
  const location = useLocation()

  return (
    <div className="flex h-screen bg-slate-50">
      {/* Sidebar */}
      <div className="flex w-64 flex-col border-r bg-white">
        <div className="border-b p-4">
          <Link to="/customer/dashboard" className="font-bold text-xl">
            <span className="text-slate-900">Snap</span>
            <span className="text-emerald-600">Serve</span>
          </Link>
          <p className="mt-1 text-slate-500 text-sm">Customer Portal</p>
        </div>

        <nav className="flex-1 space-y-1 p-4">
          {navigation.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.href
            return (
              <Link
                key={item.name}
                to={item.href}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 font-medium text-sm transition-colors ${
                  isActive ? 'bg-emerald-50 text-emerald-600' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.name}
              </Link>
            )
          })}
        </nav>

        <div className="border-t p-4">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 font-medium text-sm text-white">
              {user?.email?.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-slate-900 text-sm">{user?.email}</p>
              <p className="text-slate-500 text-xs">Customer</p>
            </div>
          </div>
          <button
            onClick={logout}
            className="w-full rounded-lg px-3 py-2 text-slate-700 text-sm transition-colors hover:bg-slate-100"
          >
            Logout
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto">
        <main className="p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
