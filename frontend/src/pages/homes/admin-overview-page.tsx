import type { LucideIcon } from 'lucide-react'
import { BadgeCheck, FolderCog, MessageSquareWarning, UserX } from 'lucide-react'
import { useSignedInAccount } from './use-signed-in-account'

const TOOLS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: BadgeCheck,
    title: 'Verify pros',
    body: 'Review pros who aren’t verified yet, and grant or revoke the Verified badge.',
  },
  {
    icon: UserX,
    title: 'Suspend accounts',
    body: 'Stop a customer or pro from logging in, and hide suspended pros from search.',
  },
  {
    icon: FolderCog,
    title: 'Categories and cities',
    body: 'Add, rename, reorder and retire the services and places people search by.',
  },
  {
    icon: MessageSquareWarning,
    title: 'Hide reviews',
    body: 'Take abusive reviews out of view and out of a pro’s rating.',
  },
]

/** The admin's home. Each tool arrives with its own slice. */
export function AdminOverviewPage() {
  const account = useSignedInAccount()

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-16">
      <title>Admin overview | SnapServe</title>
      <h1 className="font-bold text-headline">Overview</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        Signed in as {account.displayName}. Marketplace numbers will appear here once there are
        bookings to count.
      </p>

      <h2 className="mt-12 font-semibold text-title">Admin tools on the way</h2>
      <ul className="mt-6 grid gap-x-10 gap-y-8 sm:grid-cols-2">
        {TOOLS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-muted text-foreground">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </span>
            <div>
              <p className="font-semibold text-lg leading-tight">{title}</p>
              <p className="mt-1 text-muted-foreground leading-relaxed">{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
