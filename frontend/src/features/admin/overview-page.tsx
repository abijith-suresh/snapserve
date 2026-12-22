import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { describeStatus } from '@/features/booking/format'
import { type AdminOverview, useOverview } from './api'
import { ListState, PageHeading } from './parts'

const ROLE_PLURAL = { CUSTOMER: 'Customers', PROVIDER: 'Pros', ADMIN: 'Admins' } as const

const count = (value: number) => value.toLocaleString('en-IN')

export function OverviewPage() {
  const overview = useOverview()
  return (
    <>
      <PageHeading title="Overview" lead="How the marketplace is doing, and what needs a look." />
      <div className="mt-8">
        <ListState query={overview} label="numbers">
          {(data) => <Numbers data={data} />}
        </ListState>
      </div>
    </>
  )
}

function Numbers({ data }: { data: AdminOverview }) {
  const suspended = data.accounts.reduce((sum, role) => sum + role.suspended, 0)
  const bookings = data.bookings.reduce((sum, status) => sum + status.count, 0)

  return (
    <div className="grid gap-12">
      <ul className="grid gap-3 sm:grid-cols-3">
        <Attention
          value={data.prosWaiting}
          label="Pros waiting for verification"
          to="/admin/pros"
        />
        <Attention
          value={suspended}
          label="Suspended accounts"
          to="/admin/people?status=SUSPENDED"
        />
        <Attention
          value={data.hiddenReviews}
          label="Hidden reviews"
          to="/admin/reviews?visibility=HIDDEN"
        />
      </ul>

      <div className="grid gap-x-12 gap-y-12 lg:grid-cols-2">
        <Bars
          title="People"
          rows={data.accounts.map((item) => ({
            key: item.role,
            label: ROLE_PLURAL[item.role],
            value: item.total,
            note: item.suspended > 0 ? `${count(item.suspended)} suspended` : undefined,
          }))}
        />
        <Bars
          title="Bookings by status"
          empty={bookings === 0 ? 'No bookings yet.' : undefined}
          rows={data.bookings.map((item) => ({
            key: item.status,
            label: describeStatus(item.status, '').label,
            value: item.count,
          }))}
        />
        <Bars
          title="Most booked services"
          empty={data.topCategories.length === 0 ? 'No bookings yet.' : undefined}
          rows={data.topCategories.map((item) => ({
            key: item.slug,
            label: item.name,
            value: item.bookings,
            note: undefined,
          }))}
        />
      </div>
    </div>
  )
}

function Attention({ value, label, to }: { value: number; label: string; to: string }) {
  return (
    <li>
      <Link
        to={to}
        className="group flex h-full items-center gap-4 rounded-xl border bg-card p-5 outline-none transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="font-bold text-headline tabular-nums">{count(value)}</span>
        <span className="flex-1 font-medium text-muted-foreground leading-snug">{label}</span>
        <ArrowRight
          aria-hidden="true"
          className="size-4 text-muted-foreground transition-colors group-hover:text-foreground"
        />
      </Link>
    </li>
  )
}

interface Row {
  key: string
  label: string
  value: number
  note?: string
}

/** Labelled numbers with a bar each. The numbers are the content; the bars only compare them. */
function Bars({ title, rows, empty }: { title: string; rows: Row[]; empty?: string }) {
  const largest = Math.max(1, ...rows.map((row) => row.value))
  return (
    <section>
      <h2 className="font-semibold text-title">{title}</h2>
      {empty ? (
        <p className="mt-3 text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-4 grid gap-4">
          {rows.map((row) => (
            <li key={row.key}>
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-medium">
                  {row.label}
                  {row.note ? (
                    <span className="ml-2 font-normal text-muted-foreground text-sm">
                      {row.note}
                    </span>
                  ) : null}
                </span>
                <span className="font-semibold tabular-nums">{count(row.value)}</span>
              </p>
              <div aria-hidden="true" className="mt-1.5 h-2 rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(row.value / largest) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
