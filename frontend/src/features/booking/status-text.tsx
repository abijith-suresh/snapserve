import { cn } from '@/lib/utils'
import type { BookingStatus } from './api'
import { describeStatus, type StatusTone } from './format'

export const TONE: Record<StatusTone, string> = {
  signal: 'text-signal-foreground',
  success: 'text-success',
  muted: 'text-muted-foreground',
  done: 'text-foreground',
}

/** A booking's status as coloured text. The word carries the meaning; the colour only helps. */
export function StatusText({ status, className }: { status: BookingStatus; className?: string }) {
  const { label, tone } = describeStatus(status)
  return <span className={cn('font-semibold text-sm', TONE[tone], className)}>{label}</span>
}
