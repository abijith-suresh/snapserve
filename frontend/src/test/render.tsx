import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '@/app/router'
import { ThemeProvider } from '@/app/theme'
import { Toaster } from '@/components/ui/sonner'

/**
 * Renders the real app routes (guards included) at `path`, with the toaster and a query cache. Pass
 * `queryClient` to test with the app's own defaults instead of the no-retry test cache.
 */
export function renderApp(path: string, options: { queryClient?: QueryClient } = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const user = userEvent.setup()
  // A fresh cache per test; failures surface at once instead of after retries.
  const queryClient =
    options.queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>
  )
  return { router, user, queryClient }
}
