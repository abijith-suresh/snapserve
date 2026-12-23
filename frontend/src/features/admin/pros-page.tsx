import { BadgeCheck, ChevronDown, Loader2, SearchX } from 'lucide-react'
import { type FormEvent, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { UserAvatar } from '@/components/user-avatar'
import { TextAreaField } from '@/features/auth/form-fields'
import { joined } from '@/features/discovery/format'
import { Pagination } from '@/features/discovery/pagination'
import { RatingLine } from '@/features/discovery/stars'
import { formatDuration, formatInr } from '@/features/pro/format'
import { cn } from '@/lib/utils'
import {
  type AdminPro,
  approve,
  failureMessage,
  fieldErrorOf,
  sendBack,
  useAdminAction,
  useAdminPros,
} from './api'
import {
  ActionButton,
  ConsoleHeading,
  HEADING_ID,
  ListState,
  useFilterHref,
  usePageNumber,
} from './parts'

export function ProsPage() {
  const page = usePageNumber()
  const pros = useAdminPros(page)
  const href = useFilterHref()
  const [sendingBack, setSendingBack] = useState<AdminPro | null>(null)

  return (
    <>
      <ConsoleHeading title="Pros to approve" />
      <div className="mt-6">
        <ListState query={pros} label="pros">
          {(data) =>
            data.items.length === 0 ? (
              data.totalItems > 0 ? (
                <PastTheEnd to={href({})} />
              ) : (
                <EmptyState icon={BadgeCheck} title="Nobody is waiting" />
              )
            ) : (
              <>
                <ul className="grid gap-3">
                  {data.items.map((pro) => (
                    <li key={pro.id}>
                      <ProRow pro={pro} onSendBack={() => setSendingBack(pro)} />
                    </li>
                  ))}
                </ul>
                <Pagination
                  page={page}
                  totalPages={data.totalPages}
                  href={(next) => href(next === 1 ? {} : { page: String(next) })}
                />
              </>
            )
          }
        </ListState>
      </div>
      {sendingBack ? (
        <SendBackDialog pro={sendingBack} onClose={() => setSendingBack(null)} />
      ) : null}
    </>
  )
}

export function PastTheEnd({ to }: { to: string }) {
  return (
    <EmptyState
      icon={SearchX}
      title="There’s no page that far"
      actions={
        <Button asChild>
          <Link to={to}>Go to page 1</Link>
        </Button>
      }
    />
  )
}

/** A row to recognise the pro by; opened, everything there is to judge them on. */
function ProRow({ pro, onSendBack }: { pro: AdminPro; onSendBack: () => void }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const facts = [
    pro.cities.map((city) => city.name).join(', '),
    pro.yearsExperience === undefined || pro.yearsExperience === null
      ? null
      : `${pro.yearsExperience} ${pro.yearsExperience === 1 ? 'year' : 'years'} of experience`,
    `Joined ${joined(pro.joinedAt)}`,
  ].filter(Boolean)

  return (
    <article className="rounded-xl border bg-card" aria-labelledby={`${id}-name`}>
      {/* The button stretches over the row, so anywhere on it opens the profile. */}
      <div className="relative flex items-center gap-4 rounded-xl p-4 transition-colors has-active:bg-muted has-hover:bg-muted/60 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50">
        <UserAvatar name={pro.displayName} photoUrl={pro.photoUrl} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 id={`${id}-name`} className="break-words font-semibold leading-tight">
            {pro.displayName}
          </h2>
          <p className="break-words text-muted-foreground text-sm">{pro.headline}</p>
        </div>
        <button
          type="button"
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-sm outline-none after:absolute after:inset-0 after:rounded-xl"
          aria-expanded={open}
          aria-controls={`${id}-profile`}
          aria-label={`Review ${pro.displayName}`}
          onClick={() => setOpen(!open)}
        >
          Review
          <ChevronDown aria-hidden="true" className={cn('size-5', open && 'rotate-180')} />
        </button>
      </div>
      <div id={`${id}-profile`} hidden={!open} className="border-t p-4">
        <div className="grid @2xl:grid-cols-2 gap-x-10 gap-y-4">
          <div className="min-w-0">
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-sm">
              {facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
              {pro.reviewCount > 0 ? (
                <li>
                  <RatingLine average={pro.rating} count={pro.reviewCount} />
                </li>
              ) : null}
            </ul>
            <p className="mt-3 whitespace-pre-line break-words leading-relaxed">{pro.bio}</p>
          </div>
          {pro.services.length > 0 ? (
            <ul
              aria-label={`${pro.displayName}’s services`}
              className="min-w-0 divide-y self-start border-y"
            >
              {pro.services.map((service) => (
                <li
                  key={service.title}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"
                >
                  <span>
                    <span className="font-medium">{service.title}</span>
                    <span className="ml-2 text-muted-foreground text-sm">
                      {service.categoryName}
                    </span>
                  </span>
                  <span className="text-sm tabular-nums">
                    {service.pricingType === 'HOURLY'
                      ? `${formatInr(service.price)} per hour, at least ${formatDuration(service.minimumDurationMinutes ?? 0)}`
                      : `${formatInr(service.price)}, ${formatDuration(service.durationMinutes ?? 0)}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">No active services right now.</p>
          )}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <ActionButton
            action={() => approve(pro.id)}
            done={`${pro.displayName} is approved.`}
            label={`Approve ${pro.displayName}`}
          >
            Approve
          </ActionButton>
          <Button
            variant="link"
            className="h-11 px-0 text-muted-foreground"
            aria-label={`Send ${pro.displayName} back`}
            onClick={onSendBack}
          >
            Send back
          </Button>
        </div>
      </div>
    </article>
  )
}

const MAX_REASON = 500

/** Asks what the pro should change, which they read, then sends them back. */
function SendBackDialog({ pro, onClose }: { pro: AdminPro; onClose: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const change = useAdminAction((text: string) => sendBack(pro.id, text))
  const opener = useRef(document.activeElement as HTMLElement | null)
  const field = useRef<HTMLTextAreaElement>(null)
  const id = useId()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (change.isPending) return
    const text = reason.trim()
    if (!text) {
      setError('Tell the pro what to change')
      field.current?.focus()
      return
    }
    try {
      await change.mutateAsync(text)
      toast.success(`${pro.displayName} was sent back.`)
      onClose()
    } catch (failure) {
      const invalid = fieldErrorOf(failure, 'reason')
      if (invalid) setError(invalid)
      else toast.error(failureMessage(failure))
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open || change.isPending ? undefined : onClose())}>
      <DialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          field.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const back = opener.current
          if (back?.isConnected) back.focus()
          else document.getElementById(HEADING_ID)?.focus()
        }}
      >
        <DialogTitle>Send {pro.displayName} back?</DialogTitle>
        <DialogDescription>They’ll see what you write.</DialogDescription>
        <form noValidate onSubmit={(event) => void submit(event)} className="mt-5">
          <TextAreaField
            ref={field}
            id={id}
            label="What should they change?"
            rows={4}
            maxLength={MAX_REASON}
            counter={{ length: reason.length, max: MAX_REASON }}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value)
              setError(null)
            }}
            error={error ?? undefined}
            announceError
          />
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={change.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={change.isPending}>
              {change.isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {change.isPending ? 'Sending…' : 'Send back'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
