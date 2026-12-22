import { Check, CheckCheck, Loader2 } from 'lucide-react'
import { type FormEvent, type RefObject, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { firstName } from '@/features/discovery/format'
import { ApiError } from '@/features/pro/api'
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

interface ActionsProps {
  booking: Booking
  viewer: BookingViewer
  /** The action was refused because the booking had moved on; say so where it stays visible. */
  onStale: (message: string) => void
  /** Where focus goes after a change, since the pressed button usually disappears. */
  focusAfter: RefObject<HTMLElement | null>
  /** Ids of text naming the booking, so buttons repeated down a list can be told apart. */
  describedBy?: string
}

/** What a failed action should say. */
function failureMessage(error: unknown): string {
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
  onStale,
  focusAfter,
  describedBy,
}: ActionsProps) {
  const change = useChangeBooking(booking.id)
  // The status the dialog was opened on: what the person decided about, even if it has since moved.
  const [dialog, setDialog] = useState<{ kind: 'DECLINE' | 'CANCEL'; on: BookingStatus } | null>(
    null
  )
  const [sentOn, setSentOn] = useState<BookingStatus>()
  // Held until the refreshed booking arrives, so the same thing can't be sent twice.
  const busy = change.isPending || (change.isSuccess && sentOn === booking.status)
  const { actions } = booking
  if (actions.length === 0) return null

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
      focusAfter.current?.focus()
    } catch (error) {
      if (isStale(error)) onStale(failureMessage(error))
      else toast.error(failureMessage(error))
    }
  }

  const running = change.isPending ? change.variables.action : null

  return (
    <div className="flex flex-wrap gap-2">
      {actions.includes('ACCEPT') ? (
        <Button
          size="lg"
          className="flex-1 sm:flex-none"
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => void run('ACCEPT')}
        >
          {running === 'ACCEPT' ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <Check aria-hidden="true" />
          )}
          {running === 'ACCEPT' ? 'Accepting…' : 'Accept'}
        </Button>
      ) : null}
      {actions.includes('DECLINE') ? (
        <Button
          size="lg"
          className="flex-1 sm:flex-none"
          variant="outline"
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => setDialog({ kind: 'DECLINE', on: booking.status })}
        >
          Decline
        </Button>
      ) : null}
      {actions.includes('COMPLETE') ? (
        <Button
          size="lg"
          className="flex-1 sm:flex-none"
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => void run('COMPLETE')}
        >
          {running === 'COMPLETE' ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <CheckCheck aria-hidden="true" />
          )}
          {running === 'COMPLETE' ? 'Saving…' : 'Mark completed'}
        </Button>
      ) : null}
      {actions.includes('CANCEL') ? (
        <Button
          size="lg"
          variant="ghost"
          className="flex-1 text-destructive hover:bg-destructive-soft sm:flex-none"
          disabled={busy}
          aria-describedby={describedBy}
          onClick={() => setDialog({ kind: 'CANCEL', on: booking.status })}
        >
          {viewer === 'CUSTOMER' && booking.status === 'REQUESTED'
            ? 'Withdraw request'
            : 'Cancel booking'}
        </Button>
      ) : null}
      {dialog ? (
        <ReasonDialog
          booking={booking}
          viewer={viewer}
          kind={dialog.kind}
          openedOn={dialog.on}
          onClose={() => setDialog(null)}
          onStale={onStale}
          focusAfter={focusAfter}
        />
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
    description: `${other} will see that it’s off, and the time opens up again. This can’t be undone.`,
    label: viewer === 'PROVIDER' ? `Reason for ${other}` : `Reason for ${other} (optional)`,
    required: viewer === 'PROVIDER',
    keep: withdrawing ? 'Keep request' : 'Keep booking',
    confirm: withdrawing ? 'Withdraw request' : 'Cancel booking',
    sending: withdrawing ? 'Withdrawing…' : 'Cancelling…',
    done: withdrawing ? 'Request withdrawn.' : 'Booking cancelled.',
  }
}

/** Confirms a decline or a cancellation, taking the note or reason that goes with it. */
function ReasonDialog({
  booking,
  viewer,
  kind,
  openedOn,
  onClose,
  onStale,
  focusAfter,
}: Pick<ActionsProps, 'booking' | 'viewer' | 'onStale' | 'focusAfter'> & {
  kind: 'DECLINE' | 'CANCEL'
  openedOn: BookingStatus
  onClose: () => void
}) {
  const change = useChangeBooking(booking.id)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const changed = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const opener = useRef(document.activeElement as HTMLElement | null)
  const fieldId = useId()
  const errorId = useId()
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
      toast.success(words.done)
      onClose()
    } catch (failure) {
      if (isStale(failure)) {
        changed.current = true
        onClose()
        onStale(failureMessage(failure))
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
          if (changed.current) focusAfter.current?.focus()
          else opener.current?.focus()
        }}
      >
        <DialogTitle>{words.title}</DialogTitle>
        <DialogDescription>{words.description}</DialogDescription>
        <form noValidate onSubmit={(event) => void submit(event)} className="mt-5">
          <Label htmlFor={fieldId}>{words.label}</Label>
          <textarea
            ref={field}
            id={fieldId}
            rows={3}
            maxLength={MAX_TEXT}
            required={words.required}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className="mt-2 w-full resize-y rounded-lg border border-input bg-card px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive sm:text-sm"
          />
          {error ? (
            <p id={errorId} role="alert" className="mt-1.5 text-destructive text-sm">
              {error}
            </p>
          ) : null}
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
