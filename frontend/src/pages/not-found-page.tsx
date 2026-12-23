import { MapPinX } from 'lucide-react'
import { Link } from 'react-router'
import { Page } from '@/components/layout/page'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <Page className="flex flex-1 flex-col justify-center">
      <title>Page not found | SnapServe</title>
      <EmptyState
        titleAs="h1"
        icon={MapPinX}
        title="There’s no page at this address"
        actions={
          <Button asChild>
            <Link to="/">Go to home</Link>
          </Button>
        }
      />
    </Page>
  )
}
