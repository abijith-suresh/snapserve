import { useSignedInAccount } from '@/pages/homes/use-signed-in-account'
import { DetailsCard } from './details-card'
import { PasswordCard } from './password-card'
import { PhotoCard } from './photo-card'

/** Account settings for every role: photo, name and phone, and password. */
export function AccountPage() {
  const account = useSignedInAccount()

  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-8 lg:py-14">
      <title>Account settings | SnapServe</title>
      <h1 className="font-bold text-headline">Account settings</h1>
      <p className="mt-3 text-lead text-muted-foreground">
        Your photo, how people reach you, and your password.
      </p>

      <div className="mt-8 grid gap-6">
        <PhotoCard account={account} />
        <DetailsCard account={account} />
        <PasswordCard />
      </div>
    </div>
  )
}
