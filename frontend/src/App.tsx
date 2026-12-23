import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { RouterProvider } from 'react-router'
import { createQueryClient, markStaleOnWrite } from '@/app/query-client'
import { router } from '@/app/router'
import { ThemeProvider } from '@/app/theme'
import { Toaster } from '@/components/ui/sonner'
import { restoreSession } from '@/shared/api/client'

const queryClient = createQueryClient()

export default function App() {
  useEffect(() => markStaleOnWrite(queryClient), [])

  useEffect(() => {
    void restoreSession()
  }, [])

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster position="bottom-center" />
      </QueryClientProvider>
    </ThemeProvider>
  )
}
