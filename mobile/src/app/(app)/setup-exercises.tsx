import { router } from 'expo-router'
import { ScrollView, View } from 'react-native'

import { YourExercises } from '@/strength/your-exercises'
import { Button } from '@/ui/button'
import { StepProgress } from '@/ui/step-progress'
import { Text } from '@/ui/text'

const next = () => router.replace('/setup-availability')

/**
 * Part of the fourth step of setup, once Hevy is connected: the exercises of
 * the Athlete's Hevy list they like and avoid, which go straight into their
 * first plan. Optional, and changed later from What you train.
 */
export default function SetupExercisesScreen() {
  return (
    <View
      testID="setup-exercises"
      className="flex-1 bg-background pt-safe pb-safe"
    >
      <ScrollView contentContainerClassName="gap-4 px-4 pt-5 pb-4">
        <StepProgress step={4} of={6} />
        <Text variant="title">Any exercises you love or skip?</Text>
        <Text>
          Like the ones from your Hevy list you want in your strength sessions,
          and avoid the ones you never want planned.
        </Text>
        <YourExercises />
      </ScrollView>
      <View className="gap-2 px-4 pt-2 pb-4">
        <Button testID="setup-exercises-next" label="Next" onPress={next} />
        <Text variant="caption" className="text-center">
          You can change these later in What you train.
        </Text>
      </View>
    </View>
  )
}
