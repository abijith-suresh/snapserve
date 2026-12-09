import { Link } from 'react-router'

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="text-center">
        <h1 className="mb-4 font-bold text-6xl">404</h1>
        <p className="mb-8 text-slate-600 text-xl">Page not found</p>
        <Link
          to="/"
          className="rounded-lg bg-emerald-600 px-6 py-3 text-white hover:bg-emerald-700"
        >
          Go Home
        </Link>
      </div>
    </div>
  )
}
