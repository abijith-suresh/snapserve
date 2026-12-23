import { Search, Wrench } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Page } from '@/components/layout/page'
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
      <Page
        spacing="none"
        className="grid items-center gap-14 pt-12 pb-16 md:pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16 lg:pt-24 lg:pb-24"
      >
        <div>
          <h1 className="max-w-[13ch] font-bold text-display">The right pro for the job at home</h1>
          <p className="mt-6 max-w-xl text-lead text-muted-foreground">
            Plumbers, electricians, cleaners and more who work in your city.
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
      </Page>
    </section>
  )
}

function Categories() {
  const categories = useCategories()
  return (
    <section id="services" aria-labelledby="services-heading" className="scroll-mt-20 bg-muted/60">
      <Page spacing="none" className="py-16 lg:py-24">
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
            actions={
              <Button asChild>
                <Link to="/pros">See every pro</Link>
              </Button>
            }
          />
        ) : categories.isError && !categories.data ? (
          <div role="alert" className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-3">
            <p>The list of services couldn’t be loaded.</p>
            <Button variant="outline" onClick={() => void categories.refetch()}>
              Try again
            </Button>
          </div>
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
      </Page>
    </section>
  )
}

function ProInvite() {
  return (
    <section aria-labelledby="pro-heading">
      <Page spacing="none" className="pb-16 lg:pb-24">
        {/* The band's own edges line up with the page's content, its words sit inside them. */}
        <div className="grid gap-8 rounded-2xl bg-feature px-6 py-12 text-feature-foreground sm:px-10 md:grid-cols-[minmax(0,1fr)_auto] md:items-end lg:px-14 lg:py-16">
          <div>
            <h2 id="pro-heading" className="max-w-[18ch] font-bold text-headline">
              Do this kind of work? Get booked for it.
            </h2>
            <p className="mt-4 max-w-xl text-lead opacity-90">
              You set the prices and hours, and take the jobs you want.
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
      </Page>
    </section>
  )
}
