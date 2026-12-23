import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Page } from '@/components/layout/page'
import { ErrorState, PageLoading } from '@/components/states/states'
import { Button } from '@/components/ui/button'

interface QueryStateProps<T> {
  query: UseQueryResult<T>
  /** The page's title, used while loading and in the error. */
  title: string
  /** What couldn't be loaded, e.g. "Your services couldn’t be loaded". */
  errorTitle?: string
  /** The width of the page the data is for. */
  width?: 'full' | 'narrow'
  children: (data: T) => ReactNode
}

/** A page that needs one query: a skeleton while it loads, a retry if it fails, then the page. */
export function QueryState<T>({
  query,
  title,
  errorTitle = 'Your profile couldn’t be loaded',
  width,
  children,
}: QueryStateProps<T>) {
  if (query.data !== undefined) return children(query.data)
  if (query.isError) {
    return (
      <Page width={width}>
        <title>{`${title} | SnapServe`}</title>
        <ErrorState
          titleAs="h1"
          title={errorTitle}
          description={<p>Check your connection and try again.</p>}
          actions={
            <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
              Try again
            </Button>
          }
        />
      </Page>
    )
  }
  return <PageLoading label={`Loading ${title.toLowerCase()}`} width={width} />
}
