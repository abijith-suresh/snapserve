import type { ReactNode } from 'react'

/**
 * One review in a list, the same for its pro and for an admin: who and when on the left, what was
 * said and what can be done on the right, where there is room for both.
 */
export function ReviewRow({
  who,
  labelledBy,
  children,
}: {
  /** The person, the job and the stars. */
  who: ReactNode
  labelledBy?: string
  children: ReactNode
}) {
  return (
    <article aria-labelledby={labelledBy} className="@container py-5">
      <div className="grid @2xl:grid-cols-[16rem_minmax(0,1fr)] gap-x-10 gap-y-3">
        <div className="min-w-0">{who}</div>
        <div className="min-w-0 max-w-3xl">{children}</div>
      </div>
    </article>
  )
}
