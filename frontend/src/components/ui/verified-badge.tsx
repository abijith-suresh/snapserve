import { BadgeCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Badge } from './badge'

/**
 * Shown on pros the SnapServe team has marked as Verified. It is a badge an
 * admin grants, not a background check, and the title text says so.
 */
function VerifiedBadge({ className }: { className?: string }) {
  return (
    <Badge
      variant="verified"
      className={cn('gap-1 pl-1.5', className)}
      title="Marked as Verified by the SnapServe team"
    >
      <BadgeCheck aria-hidden="true" className="size-3.5!" />
      Verified
    </Badge>
  )
}

export { VerifiedBadge }
