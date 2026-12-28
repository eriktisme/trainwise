import { useLocalSearchParams } from 'expo-router'

import { Paywall } from '@/subscription/paywall'

/** The paywall, over the Plan tab when Accept on the first Season Plan opened it, or over Home. */
export default function SubscribeScreen() {
  const { accept } = useLocalSearchParams<{ accept?: string }>()
  return accept === undefined ? (
    <Paywall offering="default" back="Home" backTo="/" />
  ) : (
    <Paywall offering="default" draftId={accept} back="Plan" backTo="/plan" />
  )
}
