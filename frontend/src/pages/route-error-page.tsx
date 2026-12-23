import { useRouteError } from 'react-router'
import { ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'

/** Shown when a page throws while rendering or loading. */
export function RouteErrorPage() {
  const error = useRouteError()
  if (import.meta.env.DEV) console.error(error)

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-5 py-16 sm:px-8">
      <title>Something went wrong | SnapServe</title>
      <ErrorState
        titleAs="h1"
        title="This page didn’t load"
        actions={<Button onClick={() => window.location.reload()}>Reload page</Button>}
      />
    </div>
  )
}
