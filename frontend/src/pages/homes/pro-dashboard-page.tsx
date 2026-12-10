import { CalendarCheck, Inbox } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useSignedInAccount } from './use-signed-in-account'

const SETUP_STEPS = [
  { title: 'Your profile', body: 'A photo, a headline and a few lines about your work.' },
  { title: 'Where you work', body: 'The cities you’re happy to travel to.' },
  { title: 'Your first service', body: 'A fixed price or an hourly rate, in a category.' },
  { title: 'Your working hours', body: 'Customers can only request times inside them.' },
]

/** The pro's home: set-up comes first, then requests and upcoming jobs. */
export function ProDashboardPage() {
  const account = useSignedInAccount()

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 lg:py-16">
      <title>Dashboard | SnapServe</title>
      <h1 className="font-bold text-headline">Hi {account.displayName}</h1>
      <p className="mt-3 max-w-xl text-lead text-muted-foreground">
        Customers can’t find you until your profile is set up. It takes a few minutes.
      </p>

      <section
        aria-labelledby="setup-heading"
        className="mt-10 rounded-2xl border bg-card p-6 shadow-xs sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="setup-heading" className="font-semibold text-title">
            Get ready to be booked
          </h2>
          <Badge variant="signal">Not listed yet</Badge>
        </div>
        <ol className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {SETUP_STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-dashed font-semibold text-muted-foreground text-sm tabular-nums"
              >
                {index + 1}
              </span>
              <div>
                <p className="font-semibold">{step.title}</p>
                <p className="mt-0.5 text-muted-foreground text-sm">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <Button asChild size="lg" className="mt-8 w-full sm:w-auto">
          <Link to="/pro/profile">Set up your profile</Link>
        </Button>
      </section>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <EmptyState
          icon={Inbox}
          title="No requests waiting"
          description={<p>New booking requests land here for you to accept or decline.</p>}
        />
        <EmptyState
          icon={CalendarCheck}
          title="No upcoming jobs"
          description={<p>Requests you accept show here, soonest first.</p>}
        />
      </div>
    </div>
  )
}
