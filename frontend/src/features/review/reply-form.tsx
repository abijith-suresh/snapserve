import { Loader2 } from 'lucide-react'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { TextAreaField } from '@/features/auth/form-fields'
import { isStale } from '@/features/booking/api'
import { firstName } from '@/features/discovery/format'
import { REVIEW_TEXT_MAX, useReplyToReview } from './api'
import { formError } from './errors'

/** The pro's one public answer to a review. */
export function ReplyForm({
  bookingId,
  proId,
  customerName,
  autoFocus = false,
  onPosted,
  onStale,
  onCancel,
}: {
  bookingId: string
  proId: string
  customerName: string
  /** The form was just asked for, so typing can start at once. */
  autoFocus?: boolean
  onPosted: () => void
  onStale: (message: string) => void
  onCancel?: () => void
}) {
  const send = useReplyToReview(bookingId, proId)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const id = useId()
  const field = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (autoFocus) field.current?.focus()
  }, [autoFocus])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (send.isPending) return
    setError('')
    if (!text.trim()) {
      setError('Write a reply before posting')
      field.current?.focus()
      return
    }
    try {
      await send.mutateAsync(text)
      toast.success('Your reply is posted.')
      onPosted()
    } catch (failure) {
      if (isStale(failure)) onStale(formError(failure))
      else {
        setError(formError(failure))
        field.current?.focus()
      }
    }
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-5">
      <TextAreaField
        ref={field}
        id={id}
        label={`Your public reply to ${firstName(customerName)}`}
        rows={4}
        maxLength={REVIEW_TEXT_MAX}
        counter={{ length: text.length, max: REVIEW_TEXT_MAX }}
        hint="It’s public. You can’t change it later."
        value={text}
        onChange={(event) => setText(event.target.value)}
        error={error}
        announceError
        readOnly={send.isPending}
      />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" disabled={send.isPending}>
          {send.isPending ? (
            <>
              <Loader2 aria-hidden="true" className="animate-spin" />
              Posting…
            </>
          ) : (
            'Post reply'
          )}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={send.isPending}>
            Not now
          </Button>
        ) : null}
      </div>
    </form>
  )
}
