import { useLocalSearchParams } from 'expo-router'
import { ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PainSheet } from '@/pain/pain-sheet'

/** Something hurts, a sheet over Home or a Workout. */
export default function PainScreen() {
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const { from } = useLocalSearchParams<{
    /** The screen it was opened over, such as Home, for the link back from a Proposal. */
    from?: string
  }>()
  return (
    // It stops at the status bar and scrolls, clipped to the sheet's rounded top, which the sheet leaves unclipped.
    <ScrollView
      style={{ maxHeight: height - top }}
      className="overflow-hidden rounded-t-[50px]"
      contentContainerClassName="bg-sheet px-4 pt-6 pb-8"
    >
      <PainSheet from={from ?? 'Home'} />
    </ScrollView>
  )
}
