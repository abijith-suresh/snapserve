import { useQueryClient } from '@tanstack/react-query'
import { Camera, Loader2, Trash2 } from 'lucide-react'
import { type ChangeEvent, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { UserAvatar } from '@/components/user-avatar'
import { FieldError } from '@/features/auth/form-fields'
import { NETWORK_ERROR } from '@/features/auth/server-errors'
import { proKeys } from '@/features/pro/api'
import { isProblem } from '@/shared/api/client'
import { type Account, updateSessionAccount } from '@/shared/api/session'
import { removePhoto, uploadPhoto } from './api'
import { photoProblem } from './schemas'

/** What the API said about a rejected upload, as one sentence. */
function rejection(error: unknown, status: number): string {
  if (isProblem(error)) return error.fieldErrors?.file ?? error.detail
  return status === 413 ? 'The image must be 5 MB or smaller' : NETWORK_ERROR
}

/** The profile photo: upload, replace or remove. Initials show when there is none. */
export function PhotoField({ account }: { account: Account }) {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null)
  const [error, setError] = useState<string | null>(null)

  function applyAccount(next: Account) {
    updateSessionAccount({ photoUrl: next.photoUrl ?? undefined })
    // A pro's profile carries the photo too.
    void queryClient.invalidateQueries({ queryKey: proKeys.profile(account.id) })
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Reset so choosing the same file again after a failure still fires a change.
    event.target.value = ''
    if (!file) return
    const problem = photoProblem(file)
    if (problem) {
      setError(problem)
      return
    }
    setError(null)
    setBusy('upload')
    try {
      const { data, error: apiError, response } = await uploadPhoto(file)
      if (data) {
        applyAccount(data)
        toast.success('Photo updated')
      } else {
        setError(rejection(apiError, response.status))
      }
    } catch {
      setError(NETWORK_ERROR)
    } finally {
      setBusy(null)
    }
  }

  async function onRemove() {
    setError(null)
    setBusy('remove')
    try {
      const { data } = await removePhoto()
      if (data) {
        applyAccount(data)
        toast.success('Photo removed')
      } else {
        setError('Couldn’t remove the photo. Try again in a moment.')
      }
    } catch {
      setError(NETWORK_ERROR)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="grid gap-3">
      <h2 className="sr-only">Photo</h2>
      <div className="flex items-center gap-4 sm:gap-5">
        <UserAvatar name={account.displayName} photoUrl={account.photoUrl} size="xl" />
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              aria-describedby={error ? errorId : undefined}
              onClick={() => input.current?.click()}
            >
              {busy === 'upload' ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <Camera aria-hidden="true" />
              )}
              {busy === 'upload' ? 'Uploading…' : account.photoUrl ? 'Change photo' : 'Add photo'}
            </Button>
            {account.photoUrl ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy !== null}
                onClick={() => void onRemove()}
              >
                {busy === 'remove' ? (
                  <Loader2 aria-hidden="true" className="animate-spin" />
                ) : (
                  <Trash2 aria-hidden="true" />
                )}
                Remove
              </Button>
            ) : null}
          </div>
          <p className="text-muted-foreground text-sm">JPEG, PNG or WebP, up to 5 MB.</p>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a photo"
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => void onPick(event)}
      />
      {/* Always mounted, so the message is announced when it appears. */}
      <div role="alert" id={errorId}>
        {error ? <FieldError>{error}</FieldError> : null}
      </div>
    </section>
  )
}
