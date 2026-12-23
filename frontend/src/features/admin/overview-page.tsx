import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { SectionNav, useWide } from '@/components/layout/section-layout'
import { describeStatus } from '@/features/booking/format'
import { type AdminOverview, useOverview } from './api'
import { ListState, PageHeading } from './parts'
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
      <PageHeading title="Overview" />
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

function Waiting({ pros }: { pros: number }) {
  if (pros === 0) return <p className="text-muted-foreground">Nobody is waiting for approval.</p>
  return (
    <Link
      to="/admin/pros"
      className="-mx-3 flex min-h-14 items-center justify-between gap-3 rounded-lg px-3 py-3 font-semibold outline-none transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {pros === 1
        ? '1 pro is waiting for approval'
        : `${count(pros)} pros are waiting for approval`}
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  )
}

interface Row {
  label: string
  value: number
  /** Where the things counted can be seen. */
  to?: string
}

function Numbers({ data }: { data: AdminOverview }) {
  const suspended = data.accounts.reduce((sum, role) => sum + role.suspended, 0)

  return (
    <div className="grid gap-10 lg:grid-cols-2 lg:gap-x-12">
      <Figures
        title="Accounts and reviews"
        rows={[
          ...data.accounts.map((item) => ({ label: ROLE_PLURAL[item.role], value: item.total })),
          {
            label: 'Suspended accounts',
            value: suspended,
            to: '/admin/people?status=SUSPENDED',
          },
          {
            label: 'Hidden reviews',
            value: data.hiddenReviews,
            to: '/admin/reviews?visibility=HIDDEN',
          },
        ]}
      />
      <Figures
        title="Bookings"
        rows={data.bookings.map((item) => ({
          label: describeStatus(item.status).label,
          value: item.count,
        }))}
      />
      <Figures
        title="Most booked services"
        empty="No bookings yet."
        rows={data.topCategories.map((item) => ({ label: item.name, value: item.bookings }))}
      />
    </div>
  )
}

function Figures({ title, rows, empty }: { title: string; rows: Row[]; empty?: string }) {
  return (
    <section>
      <h2 className="font-semibold text-title">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y">
          {rows.map((row) => (
            <li key={row.label} className="flex min-h-11 items-center justify-between gap-3">
              {row.to && row.value > 0 ? (
                <Link
                  to={row.to}
                  className="-my-px inline-flex min-h-11 items-center rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {row.label}
                </Link>
              ) : (
                <span>{row.label}</span>
              )}
              <span className="font-semibold tabular-nums">{count(row.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
