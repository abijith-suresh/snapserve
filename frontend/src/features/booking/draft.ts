import { DRAFT_PREFIX } from '@/shared/api/session'

/**
 * What the customer typed for one booking: it outlives a reload or a session that ran out, in this
 * tab only. It never goes in the URL, and is kept per account so nobody else is shown it.
 */
export interface Draft {
  note: string
  saveAddress: boolean
  /** Whether the customer ticked or unticked "Save as my address" themselves. */
  saveChosen: boolean
  /** Absent while the saved address is the one in use. */
  address?: {
    addressLine1: string
    addressLine2: string
    citySlug: string
    postalCode: string
  }
}

const keyFor = (accountId: string, proId: string) => `${DRAFT_PREFIX}${accountId}:${proId}`

export function readDraft(accountId: string, proId: string): Draft | null {
  try {
    const raw = sessionStorage.getItem(keyFor(accountId, proId))
    return raw ? (JSON.parse(raw) as Draft) : null
  } catch {
    return null
  }
}

/** Stores the draft, or forgets it when given null. Storage being unavailable is not an error. */
export function writeDraft(accountId: string, proId: string, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(keyFor(accountId, proId), JSON.stringify(draft))
    else sessionStorage.removeItem(keyFor(accountId, proId))
  } catch {
    // The flow works without it; only a reload would lose what was typed.
  }
}
