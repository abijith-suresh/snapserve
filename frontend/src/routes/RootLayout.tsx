import { LayoutDashboard, Search } from 'lucide-react'
import { Link, Outlet } from 'react-router'
import { useAuthStore } from '@/features/auth/store'

export default function RootLayout() {
  const { isAuthenticated, logout } = useAuthStore()

  return (
    <div className="min-h-screen" style={{ fontFamily: "'Manrope', sans-serif" }}>
      <nav className="border-b px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link to="/" className="font-bold text-xl">
            <span className="text-slate-900">Snap</span>
            <span className="text-emerald-600">Serve</span>
          </Link>

          <div className="flex items-center gap-6">
            <Link
              to="/specialists"
              className="flex items-center gap-2 text-slate-600 text-sm hover:text-slate-900"
            >
              <Search className="h-4 w-4" />
              Browse Specialists
            </Link>

            <div className="h-4 w-px bg-slate-300" />

            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  className="flex items-center gap-2 text-slate-600 text-sm hover:text-slate-900"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Dashboard
                </Link>
                <button
                  onClick={logout}
                  className="rounded bg-slate-100 px-3 py-1 text-sm hover:bg-slate-200"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="text-sm">
                  Login
                </Link>
                <Link
                  to="/signup"
                  className="rounded bg-emerald-600 px-3 py-1 text-sm text-white hover:bg-emerald-700"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  )
}
