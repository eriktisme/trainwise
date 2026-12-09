import { router, useLocalSearchParams } from 'expo-router'
import { ScrollView, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { openIntervalsSettings } from '@/providers/intervals-settings'
import { OneStepLeft, useThresholdReminders } from '@/thresholds/proposal-card'
import { Button } from '@/ui/button'
import { Icon } from '@/ui/icon'
import { Text } from '@/ui/text'

const close = () => {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

/**
 * A sheet right after approving a Threshold Proposal: approving changes
 * nothing in TrainWise, which follows Intervals.icu, so it says to set the
 * value there and opens it.
 */
export default function ThresholdApprovedSheet() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const reminder = useThresholdReminders().find((each) => each.id === id)
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()

  return (
    // A sheet that fits its content stops at the status bar, so at the largest text sizes it scrolls.
    <ScrollView
      testID="threshold-approved"
      style={{ maxHeight: height - top }}
      contentContainerClassName="gap-4 bg-sheet px-4 pt-6 pb-4"
    >
      <View className="flex-row gap-2.5">
        <Icon
          name="check"
          size={24}
          line="heading"
          colorClassName="accent-positive"
        />
        <View className="flex-1 gap-0.5">
          <Text variant="heading">
            {reminder === undefined ? 'Approved' : 'Approved. One step left.'}
          </Text>
          {reminder === undefined ? null : (
            <Text variant="caption">{reminder.change}</Text>
          )}
        </View>
      </View>
      {reminder === undefined ? null : <OneStepLeft reminder={reminder} />}
      {reminder === undefined ? null : (
        <Button
          testID="open-intervals-approved"
          label="Open Intervals.icu"
          onPress={async () => {
            close()
            await openIntervalsSettings()
          }}
        />
      )}
      <Button
        testID="threshold-approved-later"
        variant={reminder === undefined ? 'filled' : 'outline'}
        label={reminder === undefined ? 'Done' : 'Later'}
        onPress={close}
      />
    </ScrollView>
  )
}
