import { Badge } from '@/components/ui/badge'
import type { BookingStatus } from './api'
import { describeStatus } from './format'

const VARIANT = {
  signal: 'signal',
  success: 'success',
  muted: 'secondary',
  done: 'outline',
} as const

/** A booking's status as a coloured pill. */
export function StatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  const { label, tone } = describeStatus(status, '')
  return (
    <Badge variant={VARIANT[tone]} className={className}>
      {label}
    </Badge>
  )
}
