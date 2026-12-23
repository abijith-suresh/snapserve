import { cn } from '@/lib/utils'

/**
 * A grey shape standing in for content. It stays invisible for a moment (see index.css), so a fast
 * answer never flashes it. A `role="status"` wrapper around skeletons waits with them; any other
 * wrapper that draws its own box takes `data-slot="placeholder"`.
 */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div data-slot="skeleton" className={cn('rounded-md bg-foreground/8', className)} {...props} />
  )
}

export { Skeleton }
