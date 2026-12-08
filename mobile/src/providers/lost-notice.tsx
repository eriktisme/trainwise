import { router } from 'expo-router'
import { View } from 'react-native'

import { useLiveQuery } from '@/db/live-query'
import { intervalsConnection } from '@/db/schema'
import { ErrorState } from '@/ui/states'

import { useIntervals } from './intervals'
import { rememberedConnection } from './remembered'

const TABLES = [intervalsConnection]

/** Says Intervals.icu stopped sharing the Athlete's training, even with no signal, and leads to connecting again. */
export function LostNotice() {
  const { state } = useIntervals()
  const remembered = useLiveQuery(rememberedConnection, TABLES)
  const lost =
    state.status === 'lost' ||
    (state.status === 'unknown' && remembered === 'lost')
  if (!lost) return null
  return (
    <View testID="intervals-lost" className="pt-3">
      <ErrorState
        title="Intervals.icu stopped sharing your training"
        message="New runs and rides will not arrive until you connect again. Everything already here stays."
        action={{
          label: 'Connect again',
          onPress: () => router.push('/intervals'),
        }}
      />
    </View>
  )
}
