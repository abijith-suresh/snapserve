import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/states/states'
import { Button } from '@/components/ui/button'

interface ComingSoonPageProps {
  pageTitle: string
  icon: LucideIcon
  title: string
  description: string
}

/** Stands in for account pages until sign-up and sign-in land (#12). */
export function ComingSoonPage({ pageTitle, icon, title, description }: ComingSoonPageProps) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-16 sm:px-8">
      <title>{`${pageTitle} | SnapServe`}</title>
      <EmptyState
        titleAs="h1"
        icon={icon}
        title={title}
        description={<p>{description}</p>}
        actions={
          <>
            <Button asChild>
              <Link to="/pros">Find a pro</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/">Back to home</Link>
            </Button>
          </>
        }
      />
    </div>
  )
}
