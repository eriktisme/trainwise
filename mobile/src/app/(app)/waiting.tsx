import { useLocalSearchParams } from 'expo-router'
import { startTransition, useActionState } from 'react'

import { useDatabase } from '@/db/context'
import { pullToUpdate } from '@/update/background'
import { Screen } from '@/ui/screen'
import { WaitingForYou } from '@/waiting/waiting'

/** Everything waiting for the Athlete, from the bell in every tab's bar; a pull down looks for more. */
export default function WaitingRoute() {
  const { from } = useLocalSearchParams<{ from?: string }>()
  const db = useDatabase()
  const [, refresh, refreshing] = useActionState(async () => {
    await pullToUpdate(db)
  }, undefined)
  return (
    <Screen
      title="Waiting for you"
      back={from ?? 'Home'}
      refresh={{ onRefresh: () => startTransition(refresh), refreshing }}
    >
      <WaitingForYou />
    </Screen>
  )
}
