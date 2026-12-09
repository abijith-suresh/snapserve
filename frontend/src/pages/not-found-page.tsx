import { MapPinX } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-16 sm:px-8">
      <title>Page not found | SnapServe</title>
      <EmptyState
        titleAs="h1"
        icon={MapPinX}
        title="There’s no page at this address"
        description={<p>Check the link for typos, or start again from the home page.</p>}
        actions={
          <>
            <Button asChild>
              <Link to="/">Go to home</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/pros">Find a pro</Link>
            </Button>
          </>
        }
      />
    </div>
  )
}
