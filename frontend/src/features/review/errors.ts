import { failureMessage } from '@/features/booking/booking-actions'
import { ApiError } from '@/features/pro/api'
import { isProblem } from '@/shared/api/client'

/** What to say under a review or reply form: the API's complaint about a field, if it has one. */
export function formError(error: unknown): string {
  const field =
    error instanceof ApiError && isProblem(error.problem)
      ? Object.values(error.problem.fieldErrors ?? {})[0]
      : undefined
  return field ?? failureMessage(error)
}
