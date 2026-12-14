import { useLocalSearchParams } from 'expo-router'
import { ScrollView, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AskSheet } from '@/what-if/ask-sheet'
import { changeOf, WHAT_IFS } from '@/what-if/change'

/** One what-if's sheet, over the list or over its answer to change it, set from the params it was opened with. */
export default function AskScreen() {
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const params = useLocalSearchParams()
  const kind =
    WHAT_IFS.find((each) => each.kind === params.kind)?.kind ?? 'miss-week'
  return (
    // It stops at the status bar and scrolls, clipped to the sheet's rounded top, which the sheet leaves unclipped.
    <ScrollView
      style={{ maxHeight: height - top }}
      className="overflow-hidden rounded-t-[50px]"
      contentContainerClassName="bg-sheet px-4 pt-6 pb-8"
    >
      <AskSheet kind={kind} start={changeOf(params)} />
    </ScrollView>
  )
}
