import { Status } from '@/components/ui/status'
import type { BookingStatus } from './api'
import { describeStatus } from './format'

/** A booking's status, in its colour. */
export function StatusText({ status, className }: { status: BookingStatus; className?: string }) {
  const { label, tone } = describeStatus(status)
  return (
    <Status tone={tone} className={className}>
      {label}
    </Status>
  )
}
