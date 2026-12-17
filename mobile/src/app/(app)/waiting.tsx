import { useLocalSearchParams } from 'expo-router'

import { Screen } from '@/ui/screen'
import { WaitingForYou } from '@/waiting/waiting'

/** Everything waiting for the Athlete, from the bell in every tab's bar. */
export default function WaitingRoute() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  return (
    <Screen title="Waiting for you" back={from ?? 'Home'}>
      <WaitingForYou />
    </Screen>
  )
}
