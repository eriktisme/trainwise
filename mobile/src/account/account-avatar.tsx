import { useUser } from '@clerk/expo'

import { Avatar } from '@/ui/avatar'

import { initialsOf } from './initials'

/** The signed-in person's picture from Clerk, or their initials without one. */
export function AccountAvatar() {
  const { user } = useUser()
  return (
    <Avatar
      imageUrl={user?.hasImage ? user.imageUrl : undefined}
      initials={initialsOf({
        firstName: user?.firstName,
        lastName: user?.lastName,
        email: user?.primaryEmailAddress?.emailAddress,
      })}
    />
  )
}

/** The person's name, with their email under it, or the email alone without a name. */
export const useAccountName = (): {
  readonly title: string
  readonly detail?: string
} => {
  const { user } = useUser()
  const email = user?.primaryEmailAddress?.emailAddress ?? undefined
  const fullName = user?.fullName?.trim()
  if (fullName) return { title: fullName, detail: email }
  return { title: email ?? 'Your account' }
}
