import { ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PainSheet } from '@/pain/pain-sheet'

/** Something hurts, a sheet over Home or a Workout. */
export default function PainScreen() {
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  return (
    // A sheet that fits its content stops at the status bar, so it scrolls past that.
    <ScrollView
      style={{ maxHeight: height - top }}
      contentContainerClassName="bg-sheet px-4 pt-6 pb-8"
    >
      <PainSheet />
    </ScrollView>
  )
}
