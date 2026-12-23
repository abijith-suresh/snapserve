import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { SectionNav, useWide } from '@/components/layout/section-layout'
import { describeStatus } from '@/features/booking/format'
import { cn } from '@/lib/utils'
import { type AdminOverview, useOverview } from './api'
import { ConsoleHeading, ListState } from './parts'
import { CONSOLE_GROUPS } from './sections'

const ROLE_PLURAL = { CUSTOMER: 'Customers', PROVIDER: 'Pros', ADMIN: 'Admins' } as const

const count = (value: number) => value.toLocaleString('en-IN')

/** What needs an admin first, then the figures. On a phone it is also the way to the sections. */
export function OverviewPage() {
  const overview = useOverview()
  const wide = useWide()
  const waiting = overview.data?.prosWaiting

  return (
    <>
      <ConsoleHeading title="Overview" />
      <div className="mt-8 grid gap-10">
        {wide ? null : (
          <SectionNav
            name="Admin console"
            root="/admin"
            list
            groups={CONSOLE_GROUPS.map((group) => ({
              // This page is the overview, so it doesn't list itself.
              links: group.links
                .filter((link) => link.to !== '/admin')
                .map((link) => (link.to === '/admin/pros' ? { ...link, count: waiting } : link)),
            }))}
          />
        )}
        <ListState query={overview} label="numbers">
          {(data) => (
            <div className="grid gap-10">
              {wide ? <Waiting pros={data.prosWaiting} /> : null}
              <Numbers data={data} />
            </div>
          )}
        </ListState>
      </div>
    </>
  )
}

/** A bordered surface that opens a list, with the arrow that says so. */
const OPENS =
  'flex min-h-14 items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 font-semibold outline-none transition-colors hover:border-primary/50 hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-muted'

/** Leads the page: the one thing an admin has to act on, or that there is nothing. */
function Waiting({ pros }: { pros: number }) {
  if (pros === 0) {
    return (
      <p className="rounded-xl border bg-card px-4 py-4 text-muted-foreground">
        Nobody is waiting for approval.
      </p>
    )
  }
  return (
    <Link
      to="/admin/pros"
      className={cn(
        OPENS,
        'border-signal bg-signal-soft py-4 text-lg text-signal-foreground hover:bg-signal-soft'
      )}
    >
      {pros === 1
        ? '1 pro is waiting for approval'
        : `${count(pros)} pros are waiting for approval`}
      <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
    </Link>
  )
}

function Numbers({ data }: { data: AdminOverview }) {
  const suspended = data.accounts.reduce((sum, role) => sum + role.suspended, 0)

  return (
    <div className="grid gap-10">
      <Group title="Bookings">
        <Tiles
          className="@2xl:grid-cols-6"
          items={data.bookings.map((item) => ({
            label: describeStatus(item.status).label,
            value: item.count,
          }))}
        />
      </Group>
      <div className="grid @2xl:grid-cols-2 gap-10 @2xl:gap-x-8">
        <Group title="Accounts and reviews">
          <Tiles
            items={data.accounts.map((item) => ({
              label: ROLE_PLURAL[item.role],
              value: item.total,
            }))}
          />
          <ul className="mt-3 grid gap-3">
            <Figure
              label="Suspended accounts"
              value={suspended}
              to="/admin/people?status=SUSPENDED"
            />
            <Figure
              label="Hidden reviews"
              value={data.hiddenReviews}
              to="/admin/reviews?visibility=HIDDEN"
            />
          </ul>
        </Group>
        <Group title="Most booked services">
          {data.topCategories.length === 0 ? (
            <p className="mt-3 text-muted-foreground">No bookings yet.</p>
          ) : (
            <ol className="mt-3 divide-y rounded-xl border bg-card px-4">
              {data.topCategories.map((item) => (
                <li
                  key={item.name}
                  className="flex min-h-14 items-center justify-between gap-3 py-2"
                >
                  <span className="min-w-0 break-words">{item.name}</span>
                  <span className="font-semibold tabular-nums">{count(item.bookings)}</span>
                </li>
              ))}
            </ol>
          )}
        </Group>
      </div>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h2 className="font-semibold text-title">{title}</h2>
      {children}
    </section>
  )
}

/** Related counts side by side, each a number with its name under it. */
function Tiles({
  items,
  className,
}: {
  items: { label: string; value: number }[]
  className?: string
}) {
  return (
    <ul className={cn('mt-3 grid grid-cols-3 gap-3', className)}>
      {items.map((item) => (
        <li
          key={item.label}
          className="flex flex-col-reverse justify-end rounded-xl border bg-card p-3 sm:p-4"
        >
          <span className="text-muted-foreground text-sm leading-snug">{item.label}</span>
          <span className="font-bold text-title tabular-nums">{count(item.value)}</span>
        </li>
      ))}
    </ul>
  )
}

/** A count on its own row, which opens the list it counts when there is something in it. */
function Figure({ label, value, to }: { label: string; value: number; to: string }) {
  const content = (
    <>
      <span>{label}</span>
      <span className="ml-auto tabular-nums">{count(value)}</span>
    </>
  )
  return (
    <li>
      {value > 0 ? (
        <Link to={to} className={OPENS}>
          {content}
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        </Link>
      ) : (
        <p className="flex min-h-14 items-center gap-3 px-4 py-3 text-muted-foreground">
          {content}
        </p>
      )}
    </li>
  )
}
