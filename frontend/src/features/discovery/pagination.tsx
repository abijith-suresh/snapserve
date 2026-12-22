import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/utils'

/** Page numbers to show around the current one, with null for a gap: 1 … 4 5 6 … 12. */
export function pageWindow(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  const pages = new Set([1, total, current - 1, current, current + 1])
  if (current <= 3) [2, 3, 4].forEach((page) => pages.add(page))
  if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((page) => pages.add(page))
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b)
  const out: (number | null)[] = []
  sorted.forEach((page, index) => {
    const previous = sorted[index - 1]
    if (previous !== undefined && page - previous > 1) out.push(null)
    out.push(page)
  })
  return out
}

interface PaginationProps {
  page: number
  totalPages: number
  href: (page: number) => string
}

/** Real links, so every page has its own URL. Phones get previous and next; wider screens, numbers too. */
export function Pagination({ page, totalPages, href }: PaginationProps) {
  if (totalPages <= 1) return null
  const edge =
    'inline-flex h-11 items-center gap-1.5 rounded-xl border bg-card px-4 font-semibold text-sm outline-none transition-colors hover:border-foreground/40 focus-visible:ring-[3px] focus-visible:ring-ring/50'
  const disabled = 'pointer-events-none opacity-40'

  return (
    <nav aria-label="Pages of results" className="mt-12 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link to={href(page - 1)} rel="prev" className={edge}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Previous
        </Link>
      ) : (
        <span aria-hidden="true" className={cn(edge, disabled)}>
          <ChevronLeft className="size-4" />
          Previous
        </span>
      )}

      <p className="text-muted-foreground text-sm tabular-nums sm:hidden">
        Page {page} of {totalPages}
      </p>
      <ol className="hidden items-center gap-1 sm:flex">
        {pageWindow(page, totalPages).map((item, index) =>
          item === null ? (
            <li key={`gap-${index}`} aria-hidden="true" className="px-1 text-muted-foreground">
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                to={href(item)}
                aria-current={item === page ? 'page' : undefined}
                aria-label={`Page ${item}`}
                className={cn(
                  'grid size-11 place-items-center rounded-xl font-semibold text-sm tabular-nums outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  item === page ? 'bg-foreground text-background' : 'hover:bg-muted'
                )}
              >
                {item}
              </Link>
            </li>
          )
        )}
      </ol>

      {page < totalPages ? (
        <Link to={href(page + 1)} rel="next" className={edge}>
          Next
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      ) : (
        <span aria-hidden="true" className={cn(edge, disabled)}>
          Next
          <ChevronRight className="size-4" />
        </span>
      )}
    </nav>
  )
}
