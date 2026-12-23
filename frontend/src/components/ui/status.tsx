import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export type StatusTone = 'signal' | 'success' | 'muted' | 'done' | 'danger'

const TONE: Record<StatusTone, string> = {
  signal: 'text-signal-foreground',
  success: 'text-success',
  muted: 'text-muted-foreground',
  done: 'text-foreground',
  danger: 'text-destructive',
}

/** Where something stands, as coloured text. The words carry the meaning; the colour only helps. */
export function Status({
  tone,
  className,
  ...props
}: ComponentProps<'span'> & { tone: StatusTone }) {
  return <span className={cn('font-semibold text-sm', TONE[tone], className)} {...props} />
}
