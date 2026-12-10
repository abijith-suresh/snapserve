import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { isProblem } from '@/shared/api/client'

export const NETWORK_ERROR = 'SnapServe couldn’t be reached. Check your connection and try again.'

/**
 * Puts a problem+json response's field errors on the matching form fields (focusing the first) and
 * returns the message for the form as a whole, if the problem isn't fully explained by fields.
 */
export function applyProblem<T extends FieldValues>(
  problem: unknown,
  fields: readonly Path<T>[],
  setError: UseFormSetError<T>
): string | null {
  if (!isProblem(problem)) return 'Something went wrong on our side. Try again in a moment.'
  const fieldErrors = problem.fieldErrors ?? {}
  let matched = 0
  for (const field of fields) {
    const message = fieldErrors[field]
    if (message) {
      setError(field, { type: 'server', message }, { shouldFocus: matched === 0 })
      matched++
    }
  }
  return matched > 0 ? null : problem.detail
}

/** The form message for a 429, using its Retry-After header (seconds) when present. */
export function throttledMessage(response: Response): string {
  const seconds = Number(response.headers.get('Retry-After'))
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Too many attempts. Try again later.'
  const minutes = Math.ceil(seconds / 60)
  return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}
