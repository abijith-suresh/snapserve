import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { api, isProblem } from '@/shared/api/client'
import { type ProviderProfile, proKeys } from './api'

const LINK =
  'inline-flex min-h-11 items-center rounded-sm font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50'

/**
 * Where the admin's review of a pro stands: nothing once approved, one line while under review, and
 * after being sent back the reason, the way to fix it and the button that sends it in again.
 */
export function ApprovalNotice({ profile }: { profile: ProviderProfile }) {
  const account = useSignedInAccount()
  const queryClient = useQueryClient()
  // Always present, so the change after sending again is announced and focus has somewhere to go.
  const status = useRef<HTMLParagraphElement>(null)
  // Arriving straight from set-up, the status is what just happened.
  const fromSetUp = Boolean(useLocation().state?.submitted)
  const submitted = fromSetUp && profile.approval === 'UNDER_REVIEW'
  useEffect(() => {
    if (!submitted) return
    // A frame later: the app shell focuses the new page's content after this effect has run.
    const frame = requestAnimationFrame(() => status.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [submitted])
  const send = useMutation({
    mutationFn: async () => {
      const { error, response } = await api.POST('/api/v1/providers/me/profile/review')
      if (!response.ok) {
        throw new Error(
          isProblem(error) && response.status < 500
            ? error.detail
            : 'Something went wrong on our side. Try again in a moment.'
        )
      }
    },
    // Fail at once when offline, rather than sending whenever the connection returns.
    networkMode: 'always',
    onSuccess: () => status.current?.focus(),
    onError: (error) =>
      toast.error(
        error instanceof TypeError
          ? 'SnapServe couldn’t be reached. Check your connection and try again.'
          : error.message
      ),
    // Refused or not, the page may be behind: an admin can have decided meanwhile.
    onSettled: () => queryClient.invalidateQueries({ queryKey: proKeys.profile(account.id) }),
  })

  const underReview = profile.approval === 'UNDER_REVIEW'
  const sentBack = profile.approval === 'SENT_BACK'

  return (
    <div className={underReview || sentBack ? 'mt-4' : undefined}>
      <p
        ref={status}
        role="status"
        tabIndex={-1}
        className="rounded-sm font-semibold text-signal-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {underReview ? 'Your profile is under review. Customers can’t see it yet.' : null}
        {sentBack ? 'Your profile needs changes before customers can see it.' : null}
      </p>
      {underReview ? (
        <Link to="/settings/profile" className={LINK}>
          Edit your profile
        </Link>
      ) : null}
      {sentBack ? (
        <>
          <p className="mt-2 max-w-2xl whitespace-pre-line break-words">{profile.sentBackReason}</p>
          <div className="mt-4 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-6">
            <Button
              size="lg"
              // Not `disabled`, which would drop keyboard focus while this is on its way.
              aria-disabled={send.isPending}
              className="w-full aria-disabled:opacity-50 sm:w-auto"
              onClick={() => (send.isPending ? undefined : send.mutate())}
            >
              {send.isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              Send for review again
            </Button>
            <Link to="/settings/profile" className={LINK}>
              Edit your profile
            </Link>
          </div>
        </>
      ) : null}
    </div>
  )
}
