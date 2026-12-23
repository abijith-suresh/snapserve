import { useCallback, useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { getSession } from '@/shared/api/session'

/**
 * Asks before edits are left behind: on a link or the back button with a dialog, on closing or
 * reloading the tab with the browser's own prompt. Logging out is not held back. Render `dialog`,
 * and call `allow` before navigating away once the edits are saved.
 */
export function useUnsavedChanges(dirty: boolean) {
  const saved = useRef(false)
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) =>
        dirty &&
        !saved.current &&
        currentLocation.pathname !== nextLocation.pathname &&
        // Once the session is gone there is nothing left to save to.
        getSession().status === 'authenticated',
      [dirty]
    )
  )

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const dialog = (
    <Dialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.()
      }}
    >
      <DialogContent>
        <DialogTitle>Discard your changes?</DialogTitle>
        <DialogDescription>You haven’t saved them yet.</DialogDescription>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <Button onClick={() => blocker.reset?.()}>Keep editing</Button>
          <Button variant="ghost" onClick={() => blocker.proceed?.()}>
            Discard changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )

  const allow = useCallback(() => {
    saved.current = true
  }, [])

  return { dialog, allow }
}
