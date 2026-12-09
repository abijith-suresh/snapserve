import { CalendarPlus, Inbox, Search, Settings, Trash2, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { EmptyState, ErrorState, PageLoading } from '@/components/states/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { VerifiedBadge } from '@/components/ui/verified-badge'
import { UserAvatar } from '@/components/user-avatar'
import { SERVICE_CATEGORIES } from '@/features/catalog/categories'
import { cn } from '@/lib/utils'

/**
 * Development-only reference for SnapServe's tokens and components.
 * Registered only when import.meta.env.DEV is true. Sample names and prices
 * here are illustrations for the style guide, not product data.
 */
export function StyleGuidePage() {
  return (
    <div className="mx-auto w-full max-w-[90rem] px-5 py-12 sm:px-8">
      <title>Style guide | SnapServe</title>
      <h1 className="font-bold text-headline">Style guide</h1>
      <p className="mt-3 max-w-2xl text-lead text-muted-foreground">
        Tokens and components, rendered side by side in the light and dark themes. Overlays (menus,
        sheets, toasts) follow the theme chosen in the header.
      </p>
      <div className="mt-10 grid gap-8 xl:grid-cols-2">
        <ThemePanel theme="light" />
        <ThemePanel theme="dark" />
      </div>
    </div>
  )
}

function ThemePanel({ theme }: { theme: 'light' | 'dark' }) {
  return (
    <section
      aria-label={`${theme === 'light' ? 'Light' : 'Dark'} theme`}
      className={cn(theme, 'min-w-0 rounded-2xl border bg-background p-5 text-foreground sm:p-8')}
    >
      <p className="font-semibold text-muted-foreground text-sm">
        {theme === 'light' ? 'Light theme' : 'Dark theme'}
      </p>
      <div className="mt-6 grid gap-12">
        <Colours />
        <TypeScale />
        <SpacingRadiusShadow />
        <Buttons />
        <FormControls />
        <BadgesAndAvatars />
        <CardsAndSkeletons />
        <Overlays />
        <States />
      </div>
    </section>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="font-semibold text-title">{title}</h2>
      <Separator className="mt-3 mb-6" />
      {children}
    </div>
  )
}

const SWATCHES: { name: string; className: string; text?: string }[] = [
  { name: 'background', className: 'bg-background' },
  { name: 'card', className: 'bg-card' },
  { name: 'muted', className: 'bg-muted' },
  { name: 'border', className: 'bg-border' },
  { name: 'input', className: 'bg-input' },
  { name: 'foreground', className: 'bg-foreground' },
  { name: 'muted-foreground', className: 'bg-muted-foreground' },
  { name: 'primary', className: 'bg-primary' },
  { name: 'primary-hover', className: 'bg-primary-hover' },
  { name: 'accent', className: 'bg-accent' },
  { name: 'signal', className: 'bg-signal' },
  { name: 'signal-soft', className: 'bg-signal-soft' },
  { name: 'success', className: 'bg-success' },
  { name: 'success-soft', className: 'bg-success-soft' },
  { name: 'destructive', className: 'bg-destructive' },
  { name: 'destructive-soft', className: 'bg-destructive-soft' },
]

function Colours() {
  return (
    <Block title="Colour">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SWATCHES.map((swatch) => (
          <li key={swatch.name}>
            <div className={cn('h-14 rounded-lg border', swatch.className)} />
            <p className="mt-1.5 text-muted-foreground text-xs">{swatch.name}</p>
          </li>
        ))}
      </ul>
      <div className="mt-6 grid gap-2 text-sm">
        <p className="rounded-lg bg-primary px-3 py-2 text-primary-foreground">
          primary-foreground on primary
        </p>
        <p className="rounded-lg bg-accent px-3 py-2 text-accent-foreground">
          accent-foreground on accent
        </p>
        <p className="rounded-lg bg-signal-soft px-3 py-2 text-signal-foreground">
          signal-foreground on signal-soft
        </p>
      </div>
    </Block>
  )
}

const TYPE: { name: string; className: string; sample: string }[] = [
  { name: 'display', className: 'text-display font-bold', sample: 'A pro for the job' },
  { name: 'headline', className: 'text-headline font-bold', sample: 'How booking works' },
  { name: 'title', className: 'text-title font-semibold', sample: 'Request a time' },
  {
    name: 'lead',
    className: 'text-lead text-muted-foreground',
    sample: 'Intro paragraphs under a heading.',
  },
  {
    name: 'base',
    className: 'text-base',
    sample: 'Body copy. Fixed-price jobs show the price: ₹1,250.',
  },
  { name: 'sm', className: 'text-sm', sample: 'Supporting text and labels' },
  { name: 'xs', className: 'text-xs text-muted-foreground', sample: 'Captions and fine print' },
]

function TypeScale() {
  return (
    <Block title="Type">
      <p className="mb-6 text-muted-foreground text-sm">
        Bricolage Grotesque (variable, optical sizing) for everything. Bold for display, semibold
        for titles, regular for reading.
      </p>
      <ul className="grid gap-5">
        {TYPE.map((item) => (
          <li key={item.name} className="grid gap-1">
            <span className="text-muted-foreground text-xs">{item.name}</span>
            <span className={cn('min-w-0 break-words', item.className)}>{item.sample}</span>
          </li>
        ))}
      </ul>
    </Block>
  )
}

function SpacingRadiusShadow() {
  return (
    <Block title="Spacing, radius and elevation">
      <p className="mb-4 text-muted-foreground text-sm">
        4px base unit. Sections use 64 / 96px; cards 16 / 20px; controls 12 / 16px.
      </p>
      <ul className="grid gap-2">
        {[1, 2, 3, 4, 6, 8, 12, 16, 24].map((step) => (
          <li key={step} className="flex items-center gap-3 text-xs">
            <span className="w-10 text-muted-foreground tabular-nums">{step * 4}px</span>
            <span className="h-3 rounded-sm bg-primary" style={{ width: step * 4 }} />
          </li>
        ))}
      </ul>
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ['sm', 'rounded-sm'],
          ['md', 'rounded-md'],
          ['lg', 'rounded-lg'],
          ['xl', 'rounded-xl'],
          ['2xl', 'rounded-2xl'],
          ['full', 'rounded-full'],
        ].map(([name, className]) => (
          <div key={name} className="text-center">
            <div className={cn('mx-auto size-16 border-2 border-primary bg-accent', className)} />
            <p className="mt-1.5 text-muted-foreground text-xs">{name}</p>
          </div>
        ))}
      </div>
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {['shadow-xs', 'shadow-sm', 'shadow-md', 'shadow-lg'].map((shadow) => (
          <div key={shadow} className={cn('rounded-xl border bg-card p-4 text-xs', shadow)}>
            {shadow}
          </div>
        ))}
      </div>
    </Block>
  )
}

function Buttons() {
  return (
    <Block title="Buttons">
      <div className="flex flex-wrap items-center gap-3">
        <Button>Request this time</Button>
        <Button variant="outline">Message</Button>
        <Button variant="secondary">Save draft</Button>
        <Button variant="ghost">Cancel</Button>
        <Button variant="link">View profile</Button>
        <Button variant="destructive">
          <Trash2 />
          Delete offering
        </Button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button size="lg">
          <Search />
          Find a pro
        </Button>
        <Button size="sm">Small</Button>
        <Button size="xs">Extra small</Button>
        <Button size="icon" variant="outline" aria-label="Settings">
          <Settings />
        </Button>
        <Button disabled>Disabled</Button>
      </div>
    </Block>
  )
}

function FormControls() {
  return (
    <Block title="Form controls">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="sg-name">Full name</Label>
          <Input id="sg-name" placeholder="Asha Rao" autoComplete="off" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sg-category">Service</Label>
          <Select defaultValue="plumbing">
            <SelectTrigger id="sg-category" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SERVICE_CATEGORIES.map((category) => (
                <SelectItem key={category.slug} value={category.slug}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sg-phone">Phone</Label>
          <Input id="sg-phone" aria-invalid="true" defaultValue="98450" />
          <p className="text-destructive text-sm">Enter a 10-digit mobile number.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sg-disabled">Disabled</Label>
          <Input id="sg-disabled" disabled defaultValue="Bengaluru" />
        </div>
      </div>
    </Block>
  )
}

function BadgesAndAvatars() {
  return (
    <Block title="Badges and avatars">
      <div className="flex flex-wrap items-center gap-2">
        <VerifiedBadge />
        <Badge variant="signal">Requested</Badge>
        <Badge variant="success">Confirmed</Badge>
        <Badge variant="secondary">Completed</Badge>
        <Badge variant="destructive">Declined</Badge>
        <Badge variant="outline">Expired</Badge>
        <Badge>Hourly</Badge>
      </div>
      <div className="mt-6 flex items-center gap-3">
        <UserAvatar name="Asha Rao" size="sm" />
        <UserAvatar name="Ravi Kumar" />
        <UserAvatar name="Meenakshi" size="lg" />
        <UserAvatar name="Imran Shaikh" size="lg" className="size-14 text-lg" />
      </div>
    </Block>
  )
}

function CardsAndSkeletons() {
  return (
    <Block title="Cards and loading">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <UserAvatar name="Asha Rao" size="lg" />
              <div className="min-w-0">
                <CardTitle className="flex flex-wrap items-center gap-2">
                  Asha Rao <VerifiedBadge />
                </CardTitle>
                <CardDescription>Electrician in Pune</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span>Fan installation</span>
              <span className="font-semibold tabular-nums">₹450</span>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <span>Wiring inspection</span>
              <span className="font-semibold tabular-nums">₹350 / hr</span>
            </div>
            <Button className="mt-2">
              <CalendarPlus />
              Request a time
            </Button>
          </CardContent>
        </Card>
        <Card aria-hidden="true">
          <CardHeader>
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="mt-2 h-10 w-full rounded-lg" />
          </CardContent>
        </Card>
      </div>
    </Block>
  )
}

function Overlays() {
  return (
    <Block title="Menus, sheets and toasts">
      <div className="flex flex-wrap gap-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <UserRound />
              Account menu
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuLabel>Asha Rao</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem>My bookings</DropdownMenuItem>
            <DropdownMenuItem>Settings</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">Log out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline">Open sheet</Button>
          </SheetTrigger>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>Sheets hold mobile navigation and filters.</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
        <Button variant="outline" onClick={() => toast.success('Request sent to Asha Rao')}>
          Show toast
        </Button>
      </div>
    </Block>
  )
}

function States() {
  return (
    <Block title="Empty, error and loading states">
      <div className="grid gap-4">
        <EmptyState
          titleAs="h3"
          icon={Inbox}
          title="No requests yet"
          description={<p>When a customer requests a time with you, it shows up here.</p>}
          actions={<Button variant="outline">Edit working hours</Button>}
        />
        <ErrorState
          titleAs="h3"
          title="Bookings didn’t load"
          description={<p>Check your connection, then try again.</p>}
          actions={<Button variant="outline">Try again</Button>}
        />
        <div className="overflow-hidden rounded-2xl border">
          <PageLoading label="Loading example" />
        </div>
      </div>
    </Block>
  )
}
