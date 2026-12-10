import { type Account, useSession } from '@/shared/api/session'

/** For pages behind RequireRole, which only render with a signed-in account. */
export function useSignedInAccount(): Account {
  const session = useSession()
  if (session.status !== 'authenticated') {
    throw new Error('useSignedInAccount must be used behind RequireRole')
  }
  return session.account
}
