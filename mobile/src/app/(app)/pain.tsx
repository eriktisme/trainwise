import { ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PainSheet } from '@/pain/pain-sheet'

/** Something hurts, a sheet over Home or a Workout. */
export default function PainScreen() {
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  return (
    // It stops at the status bar and scrolls, clipped to the sheet's rounded top, which the sheet leaves unclipped.
    <ScrollView
      style={{ maxHeight: height - top }}
      className="overflow-hidden rounded-t-[50px]"
      contentContainerClassName="bg-sheet px-4 pt-6 pb-8"
    >
      <PainSheet />
    </ScrollView>
  )
}
