import { useRouteError } from 'react-router'
import { Page } from '@/components/layout/page'
import { ErrorState } from '@/components/states/states'
import { Button } from '@/components/ui/button'

/** Shown when a page throws while rendering or loading. */
export function RouteErrorPage() {
  const error = useRouteError()
  if (import.meta.env.DEV) console.error(error)

  return (
    <Page className="flex min-h-dvh flex-col justify-center">
      <title>Something went wrong | SnapServe</title>
      <ErrorState
        titleAs="h1"
        title="This page didn’t load"
        actions={<Button onClick={() => window.location.reload()}>Reload page</Button>}
      />
    </Page>
  )
}
