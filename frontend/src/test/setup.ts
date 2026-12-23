import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { toast } from 'sonner'
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest'
import { resetSession } from '@/shared/api/session'
import { server } from './server'

const noop = () => undefined

// jsdom gaps that the theme provider and Radix menus rely on.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: noop,
      removeEventListener: noop,
      addListener: noop,
      removeListener: noop,
      dispatchEvent: () => false,
    }) as MediaQueryList
}
Element.prototype.scrollIntoView ??= noop
window.scrollTo = noop
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.releasePointerCapture ??= noop

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => {
  localStorage.clear()
  resetSession()
})
afterEach(() => {
  cleanup()
  // Toasts outlive the page, and the next test's toaster would show the ones still open.
  toast.dismiss()
  server.resetHandlers()
})
afterAll(() => server.close())
