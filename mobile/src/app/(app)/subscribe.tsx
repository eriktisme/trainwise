import { useLocalSearchParams } from 'expo-router'

import { Paywall } from '@/subscription/paywall'

/** The paywall, over the Plan tab when Accept on the first Season Plan opened it, or over the screen `from` names. */
export default function SubscribeScreen() {
  const { accept, from } = useLocalSearchParams<{
    accept?: string
    from?: string
  }>()
  return accept === undefined ? (
    <Paywall offering="default" back={from ?? 'Home'} />
  ) : (
    <Paywall offering="default" draftId={accept} back="Plan" backTo="/plan" />
  )
}
