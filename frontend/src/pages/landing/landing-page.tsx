import {
  BadgeCheck,
  CalendarX2,
  HandCoins,
  type LucideIcon,
  ReceiptIndianRupee,
  Search,
  Timer,
  Wrench,
} from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { categoryIcon } from '@/features/catalog/categories'
import { useCategories } from '@/features/pro/api'
import { RequestTicket } from './request-ticket'

export function LandingPage() {
  return (
    <>
      <title>SnapServe: book a trusted local pro for work at home</title>
      <Hero />
      <Categories />
      <HowItWorks />
      <GoodToKnow />
      <ProInvite />
    </>
  )
}

// Not a possible slug, so no category can collide with it.
const ALL_SERVICES = '*'

function Hero() {
  const navigate = useNavigate()
  const [category, setCategory] = useState(ALL_SERVICES)
  const categories = useCategories()

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    navigate(category === ALL_SERVICES ? '/pros' : `/pros?category=${category}`)
  }

  return (
    <section className="overflow-hidden">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pt-12 pb-16 sm:px-8 md:pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16 lg:pt-24 lg:pb-24">
        <div>
          <h1 className="max-w-[13ch] font-bold text-display">The right pro for the job at home</h1>
          <p className="mt-6 max-w-xl text-lead text-muted-foreground">
            Find plumbers, electricians, cleaners and more who work in your city. See what each pro
            offers and what it costs, request a time that suits you, and the pro confirms.
          </p>

          <form
            onSubmit={onSubmit}
            className="mt-9 flex max-w-xl flex-col gap-3 rounded-2xl border bg-card p-3 shadow-md sm:flex-row sm:items-end"
          >
            <div className="flex-1 px-1 sm:px-2">
              <Label htmlFor="hero-category" className="mb-2 pt-1 text-muted-foreground">
                What do you need help with?
              </Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger
                  id="hero-category"
                  className="h-11! w-full border-0 px-0 font-semibold text-base shadow-none focus-visible:ring-0 sm:text-lg"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_SERVICES}>All services</SelectItem>
                  {categories.data?.map((item) => (
                    <SelectItem key={item.slug} value={item.slug}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" size="lg" className="w-full sm:w-auto">
              <Search aria-hidden="true" />
              Find a pro
            </Button>
          </form>
        </div>

        <RequestTicket className="mx-auto w-full max-w-md lg:mr-0" />
      </div>
    </section>
  )
}

function Categories() {
  const categories = useCategories()
  return (
    <section id="services" aria-labelledby="services-heading" className="scroll-mt-20 bg-muted/60">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="services-heading" className="font-bold text-headline">
            What needs doing?
          </h2>
          <Link
            to="/pros"
            className="rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            See every pro
          </Link>
        </div>
        {categories.data?.length === 0 ? (
          <EmptyState
            className="mt-10"
            icon={Wrench}
            title="No services are listed yet"
            description={<p>Check back soon.</p>}
          />
        ) : categories.isError && !categories.data ? (
          <p role="alert" className="mt-10 text-muted-foreground">
            The list of services couldn’t be loaded. Reload the page, or see every pro.
          </p>
        ) : (
          <ul className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            {categories.data
              ? categories.data.map(({ slug, name, description }) => {
                  const Icon = categoryIcon(slug)
                  return (
                    <li key={slug}>
                      <Link
                        to={`/pros?category=${slug}`}
                        className="group flex h-full flex-col rounded-xl border bg-card p-4 outline-none transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:p-5"
                      >
                        <span className="grid size-12 place-items-center rounded-xl bg-muted text-foreground transition-colors group-hover:bg-accent group-hover:text-accent-foreground">
                          <Icon aria-hidden="true" className="size-6" strokeWidth={1.75} />
                        </span>
                        <span className="mt-6 font-semibold text-lg leading-tight">{name}</span>
                        {description ? (
                          <span className="mt-1 text-muted-foreground text-sm leading-snug">
                            {description}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  )
                })
              : Array.from({ length: 8 }, (_, index) => (
                  <li key={index} aria-hidden="true">
                    <Skeleton className="h-40 rounded-xl" />
                  </li>
                ))}
          </ul>
        )}
      </div>
    </section>
  )
}

const STEPS = [
  {
    title: 'Find a pro',
    body: 'Browse by service and city. Each pro lists what they offer, at a fixed price or an hourly rate.',
  },
  {
    title: 'Request a time',
    body: 'Pick an offering and one of the pro’s open slots, then add your address and a note about the job.',
  },
  {
    title: 'The pro confirms',
    body: 'Your request waits for the pro to accept or decline. You’ll see the answer in your bookings.',
  },
  {
    title: 'Review the work',
    body: 'Once the job is done, rate it from 1 to 5 and say how it went, to help the next person choose.',
  },
]

function HowItWorks() {
  return (
    <section aria-labelledby="how-heading">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
        <h2 id="how-heading" className="max-w-xl font-bold text-headline">
          How booking works
        </h2>
        <p className="mt-4 max-w-xl text-lead text-muted-foreground">
          A booking is a request until the pro says yes. Nothing is confirmed on their behalf.
        </p>
        <ol className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {STEPS.map((step, index) => (
            <li key={step.title} className="relative border-t-2 pt-6">
              <span
                aria-hidden="true"
                className="absolute -top-[2px] left-0 h-[2px] w-10 bg-primary"
              />
              <span className="font-semibold text-primary tabular-nums">Step {index + 1}</span>
              <h3 className="mt-2 font-semibold text-title">{step.title}</h3>
              <p className="mt-3 text-muted-foreground leading-relaxed">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

const FACTS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: ReceiptIndianRupee,
    title: 'Prices before you book',
    body: 'Fixed-price jobs show the price. Hourly jobs show the rate and an estimate for the hours you choose.',
  },
  {
    icon: Timer,
    title: 'Requests, not instant bookings',
    body: 'A pro has to accept before a booking is confirmed. A request nobody answers expires at its start time.',
  },
  {
    icon: BadgeCheck,
    title: 'What Verified means',
    body: 'The SnapServe team has looked over the pro’s profile and marked it Verified. It is not a background check.',
  },
  {
    icon: HandCoins,
    title: 'No payments through SnapServe',
    body: 'SnapServe doesn’t take or hold money. You agree how to pay with your pro.',
  },
  {
    icon: CalendarX2,
    title: 'Cancel before it starts',
    body: 'You can cancel a requested or confirmed booking any time before the job begins.',
  },
]

function GoodToKnow() {
  return (
    <section aria-labelledby="facts-heading" className="border-t">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-16 lg:py-24">
        <div>
          <h2 id="facts-heading" className="font-bold text-headline lg:sticky lg:top-28">
            Good to know before you book
          </h2>
        </div>
        <dl className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
          {FACTS.map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <dt className="flex items-center gap-3 font-semibold text-lg">
                <Icon aria-hidden="true" className="size-5 shrink-0 text-primary" />
                {title}
              </dt>
              <dd className="mt-2 text-muted-foreground leading-relaxed">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

function ProInvite() {
  return (
    <section aria-labelledby="pro-heading" className="px-5 pb-16 sm:px-8 lg:pb-24">
      <div className="mx-auto grid max-w-6xl gap-8 rounded-2xl bg-feature px-6 py-12 text-feature-foreground sm:px-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-end lg:px-14 lg:py-16">
        <div>
          <h2 id="pro-heading" className="max-w-[18ch] font-bold text-headline">
            Do this kind of work? Get booked for it.
          </h2>
          <p className="mt-4 max-w-xl text-lead opacity-90">
            Set up a profile, list your services with fixed or hourly prices, and choose the hours
            you work. You decide which requests to accept.
          </p>
        </div>
        <Button
          asChild
          size="lg"
          className="bg-feature-foreground text-feature hover:bg-feature-foreground/90"
        >
          <Link to="/become-a-pro">Become a pro</Link>
        </Button>
      </div>
    </section>
  )
}
