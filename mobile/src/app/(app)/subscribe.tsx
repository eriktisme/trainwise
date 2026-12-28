import { useLocalSearchParams } from 'expo-router'
import { useNavigationState } from 'expo-router/react-navigation'

import { Paywall } from '@/subscription/paywall'
import { earlierScreens } from '@/ui/back-history'

/** The paywall, over the Plan tab when Accept on the first Season Plan opened it, or over the screen it was opened from, which `from` may name. */
export default function SubscribeScreen() {
  const { accept, from } = useLocalSearchParams<{
    accept?: string
    from?: string
  }>()
  const before = useNavigationState(
    ({ routes, index }) => earlierScreens(routes, index)[0]?.title
  )
  return accept === undefined ? (
    <Paywall offering="default" back={from ?? before ?? 'Home'} />
  ) : (
    <Paywall offering="default" draftId={accept} back="Plan" backTo="/plan" />
  )
}
