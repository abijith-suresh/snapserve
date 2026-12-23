import { Loader2 } from 'lucide-react'
import { type FormEvent, type ReactNode, type RefObject, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { TextAreaField } from '@/features/auth/form-fields'
import { firstName } from '@/features/discovery/format'
import { ApiError } from '@/features/pro/api'
import { cn } from '@/lib/utils'
import { isProblem } from '@/shared/api/client'
import {
  type Booking,
  type BookingStatus,
  type BookingViewer,
  isStale,
  useChangeBooking,
} from './api'
import { bookingDay } from './format'

const MAX_TEXT = 500

/** A decline or cancellation waiting to be confirmed, as things stood when it was asked for. */
export interface Ask {
  kind: 'DECLINE' | 'CANCEL'
  booking: Booking
  viewer: BookingViewer
  focusAfter: RefObject<HTMLElement | null>
  onChanged?: OnChanged
}

/**
 * Told the status an action was taken on, once it has succeeded, by a page that has to wait for the
 * new one to be on screen before it moves focus. Without it, focus goes to `focusAfter` at once.
 */
type OnChanged = (from: BookingStatus) => void

/** What a page lends the buttons of its bookings; see `useBookingControls`. */
export interface BookingControls {
  /** Opens the confirmation, which the page holds so that a refresh can't take it away. */
  onAsk: (ask: Ask) => void
  /** The action was refused because the booking had moved on. */
  onStale: (message: string, bookingId: string) => void
  /** A booking still showing what it was before a refusal; its buttons wait for a refresh. */
  blockedId: string | null
}

interface ActionsProps {
  booking: Booking
  viewer: BookingViewer
  controls: BookingControls
  /** Where focus goes after a change, since the pressed button usually disappears. */
  focusAfter: RefObject<HTMLElement | null>
  onChanged?: OnChanged
  /** Ids of text naming the booking, so buttons repeated down a list can be told apart. */
  describedBy?: string
  /** In a list row: compact, and without cancelling, which is left to the booking's page. */
  inRow?: boolean
  /** One more thing to do about it, shown with the buttons. */
  extra?: ReactNode
  className?: string
}

/** What a failed action should say. */
export function failureMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return 'SnapServe couldn’t be reached. Check your connection and try again.'
  }
  if (error.status < 500 && isProblem(error.problem)) return error.problem.detail
  if (error.status === 503 && isProblem(error.problem)) return error.problem.detail
  return 'Something went wrong on our side. Try again in a moment.'
}

/** The buttons for whatever the server says this person can do to the booking right now. */
export function BookingActions({
  booking,
  viewer,
  controls,
  focusAfter,
  onChanged,
  describedBy,
  inRow = false,
  extra,
  className,
}: ActionsProps) {
  const change = useChangeBooking(booking.id)
  const [sentOn, setSentOn] = useState<BookingStatus>()
  // Held until the refreshed booking arrives, so the same thing can't be sent twice.
  const busy =
    change.isPending ||
    (change.isSuccess && sentOn === booking.status) ||
    controls.blockedId === booking.id
  const actions = inRow ? booking.actions.filter((action) => action !== 'CANCEL') : booking.actions
  if (actions.length === 0 && !extra) return null

  const ask = (kind: Ask['kind']) =>
    controls.onAsk({ kind, booking, viewer, focusAfter, onChanged })

  async function run(action: 'ACCEPT' | 'COMPLETE') {
    setSentOn(booking.status)
    const name = firstName(booking.customer.displayName)
    try {
      await change.mutateAsync({ action })
      toast.success(
        action === 'ACCEPT'
          ? `Accepted. ${name} is booked for ${bookingDay(booking.scheduledStart, booking.timeZone)}.`
          : 'Marked completed. Nice work.'
      )
      if (onChanged) onChanged(booking.status)
      else focusAfter.current?.focus()
    } catch (error) {
      if (isStale(error)) controls.onStale(failureMessage(error), booking.id)
      else toast.error(failureMessage(error))
    }
  }

  const running = change.isPending ? change.variables.action : null

  const button = inRow
    ? ({ size: 'default', className: 'h-11 min-w-24' } as const)
    : ({ size: 'lg', className: 'flex-1 sm:flex-none' } as const)

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {actions.includes('ACCEPT') ? (
        <Button
          {...button}
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => void run('ACCEPT')}
        >
          {running === 'ACCEPT' ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {running === 'ACCEPT' ? 'Accepting…' : 'Accept'}
        </Button>
      ) : null}
      {actions.includes('DECLINE') ? (
        <Button
          {...button}
          variant="outline"
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => ask('DECLINE')}
        >
          Decline
        </Button>
      ) : null}
      {actions.includes('COMPLETE') ? (
        <Button
          {...button}
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => void run('COMPLETE')}
        >
          {running === 'COMPLETE' ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {running === 'COMPLETE' ? 'Saving…' : 'Mark completed'}
        </Button>
      ) : null}
      {extra}
      {actions.includes('CANCEL') ? (
        // Quiet, and lined up with the text above it.
        <Button
          variant="link"
          className="h-11 px-0 text-destructive"
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => ask('CANCEL')}
        >
          {viewer === 'CUSTOMER' && booking.status === 'REQUESTED'
            ? 'Withdraw request'
            : 'Cancel booking'}
        </Button>
      ) : null}
    </div>
  )
}

function wording(
  booking: Booking,
  viewer: BookingViewer,
  kind: 'DECLINE' | 'CANCEL',
  on: BookingStatus
) {
  const other = firstName((viewer === 'CUSTOMER' ? booking.pro : booking.customer).displayName)
  if (kind === 'DECLINE') {
    return {
      title: 'Decline this request?',
      description: `${other} will see that you declined, and the time opens up again.`,
      label: `Note to ${other} (optional)`,
      required: false,
      keep: 'Keep request',
      confirm: 'Decline request',
      sending: 'Declining…',
      done: 'Request declined.',
    }
  }
  const withdrawing = viewer === 'CUSTOMER' && on === 'REQUESTED'
  return {
    title: withdrawing ? 'Withdraw this request?' : 'Cancel this booking?',
    description:
      Date.parse(booking.scheduledStart) > Date.now()
        ? `${other} will see that it’s off, and the time opens up again. This can’t be undone.`
        : `${other} will see that it’s off. This can’t be undone.`,
    label: viewer === 'PROVIDER' ? `Reason for ${other}` : `Reason for ${other} (optional)`,
    required: viewer === 'PROVIDER',
    keep: withdrawing ? 'Keep request' : 'Keep booking',
    confirm: withdrawing ? 'Withdraw request' : 'Cancel booking',
    sending: withdrawing ? 'Withdrawing…' : 'Cancelling…',
    done: withdrawing ? 'Request withdrawn.' : 'Booking cancelled.',
  }
}

/** Confirms a decline or a cancellation, taking the note or reason that goes with it. */
export function ReasonDialog({
  ask: { booking, viewer, kind, focusAfter, onChanged },
  onClose,
  onStale,
}: {
  ask: Ask
  onClose: () => void
  onStale: BookingControls['onStale']
}) {
  // What the person decided about, even if the booking has moved on since.
  const openedOn = booking.status
  const change = useChangeBooking(booking.id)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const changed = useRef(false)
  const succeeded = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const opener = useRef(document.activeElement as HTMLElement | null)
  const fieldId = useId()
  const words = wording(booking, viewer, kind, openedOn)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (words.required && !text.trim()) {
      setError('Tell the customer why you’re cancelling')
      field.current?.focus()
      return
    }
    setError('')
    try {
      await change.mutateAsync(
        kind === 'DECLINE'
          ? { action: 'DECLINE', note: text }
          : { action: 'CANCEL', reason: text, expectedStatus: openedOn }
      )
      changed.current = true
      succeeded.current = true
      toast.success(words.done)
      onClose()
    } catch (failure) {
      if (isStale(failure)) {
        changed.current = true
        onClose()
        onStale(failureMessage(failure), booking.id)
        return
      }
      const fieldError =
        failure instanceof ApiError && isProblem(failure.problem)
          ? Object.values(failure.problem.fieldErrors ?? {})[0]
          : undefined
      setError(fieldError ?? failureMessage(failure))
      field.current?.focus()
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
          // A refresh may have moved the card, and its button with it, while this was open.
          if (succeeded.current && onChanged) onChanged(openedOn)
          else if (!changed.current && opener.current?.isConnected) opener.current.focus()
          else focusAfter.current?.focus()
        }}
      >
        <DialogTitle>{words.title}</DialogTitle>
        <DialogDescription>{words.description}</DialogDescription>
        <form noValidate onSubmit={(event) => void submit(event)} className="mt-5">
          <TextAreaField
            ref={field}
            id={fieldId}
            label={words.label}
            rows={3}
            maxLength={MAX_TEXT}
            counter={{ length: text.length, max: MAX_TEXT }}
            required={words.required}
            value={text}
            onChange={(event) => setText(event.target.value)}
            error={error}
            announceError
          />
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={change.isPending}>
              {words.keep}
            </Button>
            <Button type="submit" variant="destructive" disabled={change.isPending}>
              {change.isPending ? (
                <>
                  <Loader2 aria-hidden="true" className="animate-spin" />
                  {words.sending}
                </>
              ) : (
                words.confirm
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
