import { router, useLocalSearchParams } from 'expo-router'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useDatabase } from '@/db/context'
import { useAccessEnded } from '@/subscription/ended'
import { startChange } from '@/subscription/start-change'
import { ListRow } from '@/ui/list-row'
import { Text } from '@/ui/text'

/**
 * Tell TrainWise, a sheet the + in every tab's bar opens: something that
 * changed, which the plan should hear about, each a tap away from its screen.
 */
export default function TellSheet() {
  const { from = 'Home' } = useLocalSearchParams<{
    /** The tab it was opened over, which the screens it leads to link back to. */
    from?: string
  }>()
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
  const back = encodeURIComponent(from)
  const db = useDatabase()
  const ended = useAccessEnded()
  return (
    // A sheet that fits its content stops at the status bar, so at the largest text sizes it scrolls, clipped to the sheet's rounded top.
    <ScrollView
      testID="tell-sheet"
      style={{ maxHeight: height - top }}
      className="overflow-hidden rounded-t-[50px]"
      contentContainerClassName="gap-2 bg-sheet px-4 pt-6 pb-4"
    >
      <Text variant="heading">Tell TrainWise</Text>
      <View>
        <ListRow
          testID="something-hurts"
          title="Something hurts"
          detail={
            ended ? 'What to do about it today' : 'It eases your coming days'
          }
          onPress={() => router.replace(`/pain?from=${back}`)}
        />
        <ListRow
          testID="tell-time-off"
          title="Time off"
          detail="Travel, illness, a busy week"
          onPress={() =>
            startChange(
              db,
              () => router.replace(`/time-off/add?from=${back}`),
              'sheet'
            )
          }
        />
        <ListRow
          testID="tell-goal-event"
          title="A goal event"
          detail="A race to train for"
          onPress={() =>
            startChange(
              db,
              () => router.replace(`/goal-event?from=${back}`),
              'sheet'
            )
          }
          last
        />
      </View>
    </ScrollView>
  )
}
